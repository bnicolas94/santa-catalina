import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { cifrarArchivo } from './voz_backup_core.mjs'
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'voz-atomic6432-'))
after(() => {
    const resolved = fs.realpathSync(tmp)
    assert.ok(resolved.startsWith(fs.realpathSync(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('voz-atomic6432-'))
    fs.rmSync(resolved, { recursive: true })
})
const source = 'voz_stage6432_tools_source', target = 'voz_stage6432_tools_test'
function sql(database, statement) {
    const r = spawnSync('docker', ['exec', 'codex-voz-stage621-pg', 'psql', '-U', 'postgres', '-d', database, '-v', 'ON_ERROR_STOP=1', '-Atc', statement], { encoding: 'utf8' })
    assert.equal(r.status, 0, 'SQL exclusivamente sintético no completado')
    return r.stdout.trim()
}
test('pg_restore real: fallo post-data revierte todo; dump completo restaura atómicamente', async () => {
    assert.equal(sql('postgres', `SELECT count(*) FROM pg_database WHERE datname IN ('${source}','${target}')`), '0', 'Requiere bases de herramientas nuevas; no borrar bases existentes para forzar la prueba')
    for (const db of [source, target]) {
        assert.equal(spawnSync('docker', ['exec', 'codex-voz-stage621-pg', 'createdb', '-U', 'postgres', db]).status, 0)
    }
    sql(source, 'CREATE TABLE tool_parent(id integer PRIMARY KEY); CREATE TABLE tool_child(id integer PRIMARY KEY, parent_id integer REFERENCES tool_parent(id)); INSERT INTO tool_parent VALUES(1); INSERT INTO tool_child VALUES(1,1);')
    const passphrase = crypto.randomBytes(30).toString('base64')
    const keys = crypto.generateKeyPairSync('rsa', { modulusLength: 3072, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase } })
    const externalKey = path.join(tmp, 'copia-sintetica-externa.encrypted.pem')
    fs.writeFileSync(externalKey, keys.privateKey)
    async function archive(name, tables) {
        const file = path.join(tmp, name + '.dump.aes256gcm')
        const child = spawn('docker', ['exec', 'codex-voz-stage621-pg', 'pg_dump', '-U', 'postgres', '-d', source, '--format=custom', ...tables.map(t => '--table=public.' + t)], { stdio: ['ignore', 'pipe', 'pipe'] })
        child.stderr.resume()
        const completed = new Promise(resolve => { child.on('error', () => resolve(1)); child.on('close', code => resolve(code)) })
        await cifrarArchivo({ file, publicKey: keys.publicKey, source: child.stdout, completed })
        return file
    }
    const restore = file => spawnSync(process.execPath, [path.join(import.meta.dirname, 'voz_backup_cifrado.mjs'), 'restore-local', '--file', file, '--private-key', externalKey, '--database', target, '--authorize-local-restore'], { encoding: 'utf8', env: { ...process.env, VOZ_BACKUP_RECOVERY_PASSWORD: passphrase } })
    // El dump sólo del hijo crea/carga tabla y luego falla al crear la FK sin padre.
    const bad = restore(await archive('post-data-fallido', ['tool_child']))
    assert.equal(bad.status, 1)
    assert.match(bad.stderr, /pg_restore_atomico/)
    assert.doesNotMatch(bad.stderr, /postgresql:\/\/|SECRETO|Prisma|INSERT INTO/)
    assert.equal(sql(target, "SELECT count(*) FROM pg_tables WHERE schemaname='public'"), '0')
    console.log(JSON.stringify({ scenario: 'fallo_post_data', exit: 1, tablasFinales: 0, singleTransaction: true }))
    const goodFile = await archive('completo', ['tool_parent', 'tool_child'])
    const good = restore(goodFile)
    assert.equal(good.status, 0, good.stderr)
    assert.equal(sql(target, 'SELECT count(*) FROM tool_child c JOIN tool_parent p ON p.id=c.parent_id'), '1')
    assert.equal(restore(goodFile).status, 1, 'No debe sobrescribir una base ocupada')
    assert.equal(sql(target, 'SELECT count(*) FROM tool_child'), '1')
    console.log(JSON.stringify({ scenario: 'restauracion_sintetica_completa', exit: 0, filasRelacionadas: 1, baseOcupadaRechazada: true }))
})
