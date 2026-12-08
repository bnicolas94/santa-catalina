import assert from 'node:assert/strict'
import test from 'node:test'
import { tienePermisoEnSesion } from '@/lib/auth/permisosSesion'
import { permisosDesdeRol } from '@/lib/auth/permisosRol'
import { PERMISOS_MODULO } from '@/lib/auth/permisosEmpleado'
import type { PermissionKey } from '@/lib/access-control'

const claves = ['permisoVozVer', 'permisoVozCasos', 'permisoVozOportunidades', 'permisoVozEstadisticas', 'permisoVozInvitaciones', 'permisoVozConfiguracion'] as const satisfies readonly PermissionKey[]

test('los seis permisos empiezan denegados y se comprueban en sesión', () => {
    const rol = permisosDesdeRol({})
    for (const clave of claves) {
        assert.equal(PERMISOS_MODULO.some(p => p.clave === clave), true)
        assert.equal(rol?.[clave], false)
        assert.equal(tienePermisoEnSesion({ user: { rol: 'OPERARIO', permisos: rol } }, clave), false)
        assert.equal(tienePermisoEnSesion({ user: { rol: 'ADMIN' } }, clave), true)
        assert.equal(tienePermisoEnSesion({ user: { rol: 'OPERARIO', permisos: { [clave]: true } } }, clave), true)
    }
})
