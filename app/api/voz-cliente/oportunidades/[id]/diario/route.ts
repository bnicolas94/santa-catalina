import { leerJsonVoz } from '@/lib/voz-cliente/leer-json'
import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { tienePermisoEnSesion } from '@/lib/auth/permisosSesion'
import { prisma } from '@/lib/prisma'
import { errorVoz } from '@/lib/voz-cliente/api'
import { objeto, texto, VozClienteError } from '@/lib/voz-cliente/reglas'
import { validarRegistro, DiarioError } from '@/lib/diario-errores'
import { buscarDuplicadosDiario, candidatosDiario, registrosDiarioVinculados } from '@/lib/voz-cliente/diario-candidatos'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
    const session = await getServerSession(authOptions)
    if (!session?.user) return NextResponse.json({ error: 'Sesión requerida.' }, { status: 401 })
    if (!tienePermisoEnSesion(session, 'permisoVozOportunidades') || !tienePermisoEnSesion(session, 'permisoDiarioErrores'))
        return NextResponse.json({ error: 'Se requieren permisos de ambos módulos.' }, { status: 403 })
    try {
        const id = (await params).id
        const q = new URL(request.url).searchParams.get('q') ?? ''
        const [candidatos, vinculados] = await Promise.all([candidatosDiario(id, q), registrosDiarioVinculados(id)])
        return NextResponse.json({ candidatos, vinculados }, { headers: { 'Cache-Control': 'private, no-store' } })
    }
    catch (error) { return errorVoz(error) }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
    const session = await getServerSession(authOptions)
    const actor = session?.user as { id?: string; name?: string } | undefined
    if (!actor?.id) return NextResponse.json({ error: 'Sesión requerida.' }, { status: 401 })
    if (!tienePermisoEnSesion(session, 'permisoVozOportunidades') || !tienePermisoEnSesion(session, 'permisoDiarioErrores'))
        return NextResponse.json({ error: 'Se requieren permisos de ambos módulos.' }, { status: 403 })
    try {
        const { id } = await params, d = objeto(await leerJsonVoz(request))
        if (d.confirmado !== true || !texto(d.justificacion, 'Justificación', 1000)) throw new VozClienteError('Confirmá el error interno y justificá el vínculo.')
        if (!!d.registroId === !!d.registro) throw new VozClienteError('Elegí un registro existente o ingresá uno nuevo.')
        const resultado = await prisma.$transaction(async tx => {
            const oportunidad = await tx.vozOportunidad.findUnique({ where: { id }, select: { id: true, version: true, estado: true, principalId: true } })
            if (!oportunidad) throw new VozClienteError('Oportunidad inexistente.', 404)
            if (oportunidad.principalId) throw new VozClienteError('Esta oportunidad fue consolidada. Vinculá el Diario desde la oportunidad principal.', 409)
            if (oportunidad.version !== d.version) throw new VozClienteError('La oportunidad cambió.', 409)
            if (oportunidad.estado === 'CERRADA') throw new VozClienteError('Reabrí antes de vincular evidencias.', 409)
            let registroId: string
            if (d.registroId) {
                registroId = texto(d.registroId, 'Registro', 100)
                if (!(await tx.registroError.findUnique({ where: { id: registroId }, select: { id: true } }))) throw new VozClienteError('Registro inexistente.', 404)
            } else {
                const data = validarRegistro(d.registro)
                const duplicados = await buscarDuplicadosDiario(id, data, tx)
                if (duplicados.length && d.advertenciasAceptadas !== true) {
                    return { advertenciaDuplicados: true as const, duplicados }
                }
                const area = await tx.areaError.findUnique({ where: { id: data.areaId } })
                if (!area?.activa) throw new VozClienteError('Seleccioná un área activa.')
                const creado = await tx.registroError.create({ data: { ...data, creadoPorId: actor.id!, creadoPorNombre: actor.name || 'Usuario' } })
                registroId = creado.id
            }
            const existente = await tx.vozOportunidadError.findUnique({ where: { oportunidadId_registroId: { oportunidadId: id, registroId } } })
            if (existente) throw new VozClienteError('Este error ya está vinculado.', 409)
            await tx.vozOportunidadError.create({ data: { oportunidadId: id, registroId } })
            await tx.vozOportunidad.update({ where: { id }, data: { version: { increment: 1 } } })
            await tx.vozEventoOportunidad.create({ data: { oportunidadId: id, accion: 'VINCULO_DIARIO', actorId: actor.id!, despues: { registroId }, justificacion: d.justificacion as string } })
            return { advertenciaDuplicados: false as const, registroId }
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
        if (resultado.advertenciaDuplicados) {
            return NextResponse.json({ error: 'Se detectaron registros potencialmente duplicados o vinculados a reseñas. Revisalos o confirmá que es un incidente distinto.', duplicados: resultado.duplicados }, { status: 409, headers: { 'Cache-Control': 'no-store' } })
        }
        return NextResponse.json({ registroId: resultado.registroId }, { status: 201, headers: { 'Cache-Control': 'no-store' } })
    } catch (error) { return error instanceof DiarioError ? NextResponse.json({ error: error.message }, { status: 400 }) : errorVoz(error) }
}
