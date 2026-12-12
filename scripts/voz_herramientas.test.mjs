import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { Readable, Writable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { spawnSync } from 'node:child_process'
import { validarDestino, evaluarHistorial } from './voz_preflight_migraciones.mjs'
import { cifrarArchivo, autenticarArchivo, fileHash, verificarPar, argumentosRestauracion } from './voz_backup_core.mjs'
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'voz-tools6432-'))
after(() => {
    const resolved = fs.realpathSync(tmp)
    assert.ok(resolved.startsWith(fs.realpathSync(os.tmpdir()) + path.sep) && path.basename(resolved).startsWith('voz-tools6432-'))
    fs.rmSync(resolved, { recursive: true })
})
const password = crypto.randomBytes(30).toString('base64')
const makeKeys = () => crypto.generateKeyPairSync('rsa', { modulusLength: 3072, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase: password } })
const keys = makeKeys()
let sequence = 0
const latest = '20261210200000_voz_enlaces_generales', files = { anterior: 'SQL sintético\n', [latest]: 'SQL aditivo\n' }
const row = (name = 'anterior') => ({ migration_name: name, checksum: crypto.createHash('sha256').update(files[name] || '').digest('hex'), finished_at: 'fecha', rolled_back_at: null })
const evaluate = (rows = [row()], table = true, columns = []) => evaluarHistorial(rows, files, table, columns)
test('historial válido con una pendiente y dos intentos revertidos explicados', () => {
    const reverted = { migration_name: '20260815173000_crm_initial', rolled_back_at: 'fecha', finished_at: null }
    assert.equal(evaluate([row(), reverted, reverted]).go, true)
    assert.equal(evaluate([row(), reverted, reverted, reverted]).go, false)
    assert.equal(evaluate([row()]).historicalRollbackCountMatches, false)
})
test('migración finalizada desconocida produce NO-GO', () => assert.equal(evaluate([row(), row('ajena')]).go, false))
test('dos finalizadas iguales no se confunden con intentos revertidos', () => assert.deepEqual(evaluate([row(), row()]).duplicatedCompleted, ['anterior']))
test('tabla inexistente, checksum distinto y falla abierta producen NO-GO', () => {
    assert.equal(evaluate([row()], false).go, false)
    assert.equal(evaluate([{ ...row(), checksum: 'alterado' }]).go, false)
    assert.equal(evaluate([row(), { migration_name: 'fallida', finished_at: null, rolled_back_at: null }]).go, false)
})
test('migración ya aplicada, columnas inesperadas e intento revertido ajeno producen NO-GO', () => {
    assert.equal(evaluate([row(), row(latest)], true, ['nombre']).go, false)
    assert.equal(evaluate([row()], true, ['nombre']).go, false)
    assert.equal(evaluate([row(), { migration_name: 'ajena', finished_at: null, rolled_back_at: 'fecha' }]).go, false)
})
test('destino exige protocolo, host, puerto y base exactos', () => {
    const expected = { host: '127.0.0.1', port: '55433', database: 'voz_stage6432_tools_test' }
    assert.ok(validarDestino('postgresql://u:p@127.0.0.1:55433/voz_stage6432_tools_test', expected))
    for (const [key, value] of [['host', 'otro'], ['port', '5432'], ['database', 'railway'], ['host', undefined]]) assert.throws(() => validarDestino('postgresql://u:p@127.0.0.1:55433/voz_stage6432_tools_test', { ...expected, [key]: value }))
})
test('CLI rechaza destino antes de conectar o generar archivos y no expone secretos', () => {
    const env = path.join(tmp, 'fixture.env')
    fs.writeFileSync(env, 'DATABASE_URL=postgresql://sintetico:SECRETO_NO_IMPRIMIR@127.0.0.1:55433/voz_stage6432_tools_test')
    for (const script of ['voz_preflight_migraciones.mjs', 'voz_backup_cifrado.mjs']) {
        const args = script.includes('backup') ? ['backup', '--authorize-backup', '--permissions-verified', '--offline-recovery-verified'] : ['--authorize-readonly']
        const result = spawnSync(process.execPath, [path.join(import.meta.dirname, script), ...args, '--env-file', env, '--expected-host', 'no-coincide', '--expected-port', '55433', '--expected-database', 'voz_stage6432_tools_test'], { encoding: 'utf8' })
        assert.equal(result.status, 1)
        assert.match(result.stderr, /destino_antes/)
        assert.doesNotMatch(result.stderr + result.stdout, /SECRETO_NO_IMPRIMIR|postgresql:\/\//)
    }
})
async function fixture() {
    const file = path.join(tmp, 'fixture-' + sequence++ + '.dump.aes256gcm')
    await cifrarArchivo({ file, publicKey: keys.publicKey, source: Readable.from([Buffer.from('datos sintéticos de recuperación')]) })
    return file
}
test('respaldo cifrado completo recupera desde copia externa de privada cifrada', async () => {
    const file = await fixture()
    const external = path.join(tmp, 'copia-externa.encrypted.pem')
    fs.writeFileSync(external, keys.privateKey)
    assert.match(fs.readFileSync(external, 'utf8'), /BEGIN ENCRYPTED PRIVATE KEY/)
    const recovered = await autenticarArchivo({ file, privateKey: fs.readFileSync(external), passphrase: password })
    const chunks = []
    await pipeline(fs.createReadStream(file, { start: 21, end: recovered.size - 17 }), recovered.decrypt(), new Writable({ write(chunk, _encoding, cb) { chunks.push(chunk); cb() } }))
    assert.equal(Buffer.concat(chunks).toString(), 'datos sintéticos de recuperación')
    recovered.key.fill(0)
})
test('privada de otro par y contraseña errónea se rechazan', async () => {
    const file = await fixture(), other = makeKeys()
    assert.throws(() => verificarPar(keys.publicKey, other.privateKey, password))
    await assert.rejects(autenticarArchivo({ file, privateKey: other.privateKey, passphrase: password }))
    await assert.rejects(autenticarArchivo({ file, privateKey: keys.privateKey, passphrase: 'incorrecta' }))
})
test('SHA alterado y GCM manipulado aun con SHA recalculado se rechazan', async () => {
    const file = await fixture()
    const changed = fs.readFileSync(file); changed[25] ^= 1; fs.writeFileSync(file, changed)
    await assert.rejects(autenticarArchivo({ file, privateKey: keys.privateKey, passphrase: password }), /SHA256/)
    const hash = await fileHash(file)
    fs.writeFileSync(file + '.sha256', hash + '\n')
    const complete = JSON.parse(fs.readFileSync(file + '.complete.json')); complete.sha256 = hash
    fs.writeFileSync(file + '.complete.json', JSON.stringify(complete))
    await assert.rejects(autenticarArchivo({ file, privateKey: keys.privateKey, passphrase: password }), /GCM/)
})
test('pg_dump fallido no promueve archivos y no se acepta un parcial', async () => {
    const file = path.join(tmp, 'fallido.dump.aes256gcm')
    await assert.rejects(cifrarArchivo({ file, publicKey: keys.publicKey, source: Readable.from([Buffer.from('incompleto')]), completed: Promise.resolve(1) }))
    assert.equal(fs.existsSync(file), false); assert.equal(fs.existsSync(file + '.complete.json'), false)
    await assert.rejects(autenticarArchivo({ file: file + '.partial', privateKey: keys.privateKey, passphrase: password }))
})
test('respaldo existente no se sobrescribe; marcador ausente se rechaza', async () => {
    const file = await fixture()
    await assert.rejects(cifrarArchivo({ file, publicKey: keys.publicKey, source: Readable.from([]) }), /EXISTENTE/)
    fs.unlinkSync(file + '.complete.json')
    await assert.rejects(autenticarArchivo({ file, privateKey: keys.privateKey, passphrase: password }))
})
test('restore exige destino permitido y una sola transacción', () => {
    assert.ok(argumentosRestauracion('voz_stage6432_tools_test').includes('--single-transaction'))
    for (const name of ['railway', 'voz_stage63_local', 'voz_stage642_restore']) assert.throws(() => argumentosRestauracion(name))
})
