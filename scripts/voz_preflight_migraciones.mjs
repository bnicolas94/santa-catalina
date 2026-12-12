// Sólo consulta: nunca invoca Prisma deploy/resolve/reset ni escribe en PostgreSQL.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import pg from 'pg'
import { pathToFileURL } from 'node:url'
const { Client } = pg
export function validarDestino(connectionString, expected) {
    const url = new URL(connectionString)
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !expected.host || !expected.port || !expected.database
        || url.hostname !== expected.host || (url.port || '5432') !== String(expected.port) || decodeURIComponent(url.pathname.slice(1)) !== expected.database) throw Error('NO_GO_DESTINO')
    return url
}
export function evaluarHistorial(rows, files, tableExists, columns) {
    const local = Object.keys(files).sort()
    const completed = rows.filter(r => r.finished_at && !r.rolled_back_at)
    const pending = local.filter(n => !completed.some(r => r.migration_name === n))
    const unknownCompleted = [...new Set(completed.filter(r => !local.includes(r.migration_name)).map(r => r.migration_name))]
    const duplicatedCompleted = [...new Set(completed.filter(r => completed.filter(o => o.migration_name === r.migration_name).length > 1).map(r => r.migration_name))]
    const modified = completed.filter(r => {
        if (!local.includes(r.migration_name)) return false
        const content = files[r.migration_name]
        return ![content, content.replace(/\r\n/g, '\n'), content.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n')]
            .some(value => crypto.createHash('sha256').update(value).digest('hex') === r.checksum)
    }).map(r => r.migration_name)
    const failed = rows.filter(r => !r.finished_at && !r.rolled_back_at).map(r => r.migration_name)
    const reverted = rows.filter(r => r.rolled_back_at).map(r => r.migration_name)
    const unexpectedReverted = reverted.filter(n => n !== '20260815173000_crm_initial')
    const historicalRollbackCountMatches = reverted.length === 2 // Dos intentos revisados en 6.4.2.
    const go = tableExists && !columns.length && !unknownCompleted.length && !duplicatedCompleted.length && !modified.length && !failed.length && !unexpectedReverted.length && historicalRollbackCountMatches
        && JSON.stringify(pending) === JSON.stringify(['20261210200000_voz_enlaces_generales'])
    return { go, pending, modified, failed, unknownCompleted, duplicatedCompleted, tableExists, columns, revertedHistorical: reverted, unexpectedReverted, historicalRollbackCountMatches }
}
async function main() {
    const flag = process.argv.indexOf('--env-file')
    if (flag < 0 || !process.argv.includes('--authorize-readonly')) throw Error('Se requiere archivo explícito y autorización de lectura')
    const line = fs.readFileSync(process.argv[flag + 1], 'utf8').split(/\r?\n/).find(v => v.startsWith('DATABASE_URL='))
    if (!line) throw Error('Conexión no disponible')
    const connectionString = line.slice(13).trim().replace(/^['"]|['"]$/g, '')
    const value = flag => process.argv[process.argv.indexOf(flag) + 1]
    validarDestino(connectionString, { host: process.argv.includes('--expected-host') && value('--expected-host'), port: process.argv.includes('--expected-port') && value('--expected-port'), database: process.argv.includes('--expected-database') && value('--expected-database') })
    const client = new Client({ connectionString, connectionTimeoutMillis: 10000 })
    try {
        await client.connect()
        await client.query('BEGIN READ ONLY')
        await client.query("SET LOCAL statement_timeout = '10s'")
        const { rows: sizes } = await client.query('SELECT pg_database_size(current_database())::text AS bytes')
        const { rows } = await client.query('SELECT migration_name, checksum, finished_at, rolled_back_at FROM public._prisma_migrations')
        const root = path.join(import.meta.dirname, '../prisma/migrations')
        const files = Object.fromEntries(fs.readdirSync(root).filter(n => fs.existsSync(path.join(root, n, 'migration.sql'))).map(n => [n, fs.readFileSync(path.join(root, n, 'migration.sql'), 'utf8')]))
        const { rows: table } = await client.query("SELECT to_regclass('public.voz_enlaces_generales') IS NOT NULL AS existe")
        const { rows: columns } = await client.query("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='voz_enlaces_generales' AND column_name IN ('nombre','descripcion','origen','campana','version') ORDER BY column_name")
        await client.query('ROLLBACK')
        const result = evaluarHistorial(rows, files, table[0].existe, columns.map(r => r.column_name))
        console.log(JSON.stringify({ ...result, databaseBytes: sizes[0].bytes }))
        if (!result.go) process.exitCode = 1
    } finally { await client.end() }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main().catch(error => { console.error(JSON.stringify({ go: false, etapa: error.message === 'NO_GO_DESTINO' ? 'destino_antes_de_conectar' : 'consulta_solo_lectura', error: 'Comprobación no completada; detener el procedimiento' })); process.exitCode = 1 })
