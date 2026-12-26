/**
 * Proyección de solo lectura del desglose guardado en la liquidación.
 * No consulta fichadas ni recalcula horas, importes o estados de asistencia.
 */
function textoDato(valor: unknown): string {
    return typeof valor === 'string' && valor.trim() && !/^[-–—\s:]+$/.test(valor)
        ? valor.trim() : 'Sin registrar'
}

function numeroDato(valor: unknown): string {
    return typeof valor === 'number' && Number.isFinite(valor) ? String(valor) : 'Sin dato'
}

export function desgloseBorradorVisible(desglose: unknown): string {
    if (!Array.isArray(desglose) || !desglose.length) return 'Sin desglose guardado'
    return desglose.map((valor: unknown) => {
        if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return 'Jornada inválida; revisar borrador'
        const dia = valor as Record<string, unknown>
        const estados = [
            dia.esFranco === true ? 'Franco' : '',
            dia.esInasistencia === true ? 'Inasistencia' : '',
            dia.esFeriado === true ? 'Feriado' : '',
            dia.esJustificado === true ? 'Justificado' : '',
            dia.ajusteManual === true ? 'Ajuste registrado' : '',
        ].filter(Boolean).join(', ')
        return [
            textoDato(dia.fecha),
            'Entrada: ' + textoDato(dia.entrada),
            'Salida: ' + textoDato(dia.salida),
            'Horas trabajadas: ' + numeroDato(dia.horasTrabajadas),
            'Horas extras: ' + numeroDato(dia.horasExtras),
            'Jornada prevista: ' + numeroDato(dia.horasJornada),
            'Total día: $' + numeroDato(dia.totalDia),
            estados,
        ].filter(Boolean).join(' | ')
    }).join('\n')
}
