// Herramienta manual: ninguna operación se ejecuta desde npm start o Railway.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { pipeline } from 'node:stream/promises'
import { Writable } from 'node:stream'
const MAGIC = Buffer.from('SC6421GCM') // Formato AES-256-GCM de 6.4.2.
const ROOT = 'C:\\Backups\\SantaCatalina\\VozCliente'
const arg = key => process.argv[process.argv.indexOf(key) + 1]
const has = key => process.argv.includes(key)
const sha = data => crypto.createHash('sha256').update(data).digest('hex')
async function fileHash(file) {
    const hash = crypto.createHash('sha256')
    for await (const chunk of fs.createReadStream(file)) hash.update(chunk)
    return hash.digest('hex')
}
function password() {
    const value = process.env.VOZ_BACKUP_RECOVERY_PASSWORD
    if (!value || value.length < 20) throw Error('Definí una contraseña de recuperación de al menos 20 caracteres mediante entrada protegida.')
    return value
}
function pair(passphrase) {
    return crypto.generateKeyPairSync('rsa', { modulusLength: 3072, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase } })
}
function wrap(key, publicKey) {
    return crypto.publicEncrypt({ key: publicKey, oaepHash: 'sha256', padding: crypto.constants.RSA_PKCS1_OAEP_PADDING }, key)
}
function unwrap(value, privateKey, passphrase) {
    return crypto.privateDecrypt({ key: privateKey, passphrase, oaepHash: 'sha256', padding: crypto.constants.RSA_PKCS1_OAEP_PADDING }, value)
}
async function main() {
    const command = process.argv[2]
    if (command === 'self-test') {
        const passphrase = crypto.randomBytes(40).toString('base64')
        const keys = pair(passphrase), key = crypto.randomBytes(32), iv = crypto.randomBytes(12)
        const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
        const plain = Buffer.from('fixture sintetico, sin datos productivos')
        const encrypted = Buffer.concat([MAGIC, iv, cipher.update(plain), cipher.final(), cipher.getAuthTag()])
        // Se recupera desde PKCS#8 cifrado y contraseña, sin DPAPI/perfil Windows.
        const recovered = unwrap(wrap(key, keys.publicKey), keys.privateKey, passphrase)
        const decipher = crypto.createDecipheriv('aes-256-gcm', recovered, encrypted.subarray(9, 21))
        decipher.setAuthTag(encrypted.subarray(-16))
        if (!Buffer.concat([decipher.update(encrypted.subarray(21, -16)), decipher.final()]).equals(plain)) throw Error('Falló recuperación sintética')
        console.log(JSON.stringify({ aes256gcm: true, rsaOaepSha256: true, encryptedPkcs8: true, independentDpapi: true, filesCreated: 0, databaseConnections: 0 }))
        return
    }
    if (command === 'init-recovery') {
        if (!has('--authorize-key-creation')) throw Error('Falta autorización explícita de creación de clave')
        const keys = pair(password())
        fs.writeFileSync(path.join(ROOT, 'recovery-public.pem'), keys.publicKey, { flag: 'wx' })
        fs.writeFileSync(path.join(ROOT, 'recovery-private.encrypted.pem'), keys.privateKey, { flag: 'wx' })
        console.log('Clave privada PKCS#8 cifrada creada; custodiar copia externa y contraseña por canales separados.')
        return
    }
    if (command === 'backup') {
        if (!has('--authorize-backup') || !has('--permissions-verified') || !has('--offline-recovery-verified')) throw Error('Faltan confirmaciones previas del runbook')
        if (process.platform !== 'win32') throw Error('El destino autorizado del backup requiere Windows')
        if (fs.statfsSync(ROOT).bavail * fs.statfsSync(ROOT).bsize < 2 * 1024 ** 3) throw Error('Se requieren al menos 2 GiB libres')
        const publicKey = fs.readFileSync(path.join(ROOT, 'recovery-public.pem'))
        const parsedKey = crypto.createPublicKey(publicKey)
        if (parsedKey.asymmetricKeyType !== 'rsa' || parsedKey.asymmetricKeyDetails.modulusLength < 3072) throw Error('Clave RSA insuficiente')
        const key = crypto.randomBytes(32), iv = crypto.randomBytes(12)
        const file = path.join(ROOT, 'voz-produccion-' + new Date().toISOString().replace(/[:.]/g, '-') + '.dump.aes256gcm')
        fs.writeFileSync(file + '.key.rsa.json', JSON.stringify({ algorithm: 'RSA-OAEP-SHA256', wrappedKey: wrap(key, publicKey).toString('base64'), recipientSha256: sha(publicKey) }), { flag: 'wx' })
        const envFile = arg('--env-file')
        if (!has('--env-file') || !envFile) throw Error('Indicá explícitamente el archivo de conexión')
        const line = fs.readFileSync(envFile, 'utf8').split(/\r?\n/).find(value => value.startsWith('DATABASE_URL='))
        if (!line) throw Error('No hay DATABASE_URL en el archivo indicado')
        const url = new URL(line.slice(13).trim().replace(/^['"]|['"]$/g, ''))
        if (!has('--expected-host') || !has('--expected-port') || !has('--expected-database') || url.hostname !== arg('--expected-host') || (url.port || '5432') !== arg('--expected-port') || url.pathname.slice(1) !== arg('--expected-database')) throw Error('El destino no coincide con los metadatos aprobados')
        const env = { ...process.env, PGHOST: url.hostname, PGPORT: url.port || '5432', PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: url.pathname.slice(1), PGSSLMODE: url.searchParams.get('sslmode') || 'prefer' }
        const child = spawn('docker', ['run', '--rm', '-e', 'PGHOST', '-e', 'PGPORT', '-e', 'PGUSER', '-e', 'PGPASSWORD', '-e', 'PGDATABASE', '-e', 'PGSSLMODE', 'postgres:17-alpine', 'pg_dump', '--format=custom', '--no-password'], { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
        child.stderr.resume() // No imprimir mensajes que puedan contener conexión.
        const completed = new Promise((resolve, reject) => { child.on('error', reject); child.on('close', code => resolve(code)) })
        const out = fs.createWriteStream(file + '.partial', { flags: 'wx' })
        out.write(MAGIC); out.write(iv)
        const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
        await pipeline(child.stdout, cipher, out)
        if (await completed !== 0) throw Error('pg_dump falló; el archivo .partial no es un respaldo válido')
        fs.appendFileSync(file + '.partial', cipher.getAuthTag())
        fs.renameSync(file + '.partial', file)
        const hash = await fileHash(file)
        fs.writeFileSync(file + '.sha256', hash + '\n', { flag: 'wx' })
        key.fill(0)
        console.log(JSON.stringify({ file: path.basename(file), sha256: hash, bytes: fs.statSync(file).size }))
        return
    }
    if (command === 'verify' || command === 'decrypt' || command === 'restore-local') {
        const file = arg('--file')
        if (!has('--file') || !file) throw Error('Indicá --file')
        if (await fileHash(file) !== fs.readFileSync(file + '.sha256', 'utf8').trim()) throw Error('SHA-256 incorrecto')
        const header = Buffer.alloc(21), tag = Buffer.alloc(16), size = fs.statSync(file).size
        const fd = fs.openSync(file, 'r')
        try { fs.readSync(fd, header, 0, 21, 0); fs.readSync(fd, tag, 0, 16, size - 16) } finally { fs.closeSync(fd) }
        if (!header.subarray(0, 9).equals(MAGIC)) throw Error('Formato inválido')
        const metadata = JSON.parse(fs.readFileSync(file + '.key.rsa.json', 'utf8'))
        const key = unwrap(Buffer.from(metadata.wrappedKey, 'base64'), fs.readFileSync(arg('--private-key')), password())
        const decrypt = () => { const d = crypto.createDecipheriv('aes-256-gcm', key, header.subarray(9)); d.setAuthTag(tag); return d }
        // Autenticar primero el archivo completo antes de emitir datos a pg_restore.
        await pipeline(fs.createReadStream(file, { start: 21, end: size - 17 }), decrypt(), new Writable({ write(_chunk, _encoding, callback) { callback() } }))
        if (command === 'restore-local') {
            if (!has('--authorize-local-restore') || arg('--database') !== 'voz_stage6432_restore') throw Error('Restauración no autorizada')
            const empty = spawnSync('docker', ['exec', 'codex-voz-stage621-pg', 'psql', '-U', 'postgres', '-d', 'voz_stage6432_restore', '-Atc', "SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema')"], { encoding: 'utf8', windowsHide: true })
            if (empty.status !== 0 || empty.stdout.trim() !== '0') throw Error('La base local debe existir y estar vacía; no se sobrescriben datos')
            const child = spawn('docker', ['exec', '-i', 'codex-voz-stage621-pg', 'pg_restore', '-U', 'postgres', '--no-owner', '--no-acl', '--exit-on-error', '-d', 'voz_stage6432_restore'], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true })
            child.stderr.resume()
            const completed = new Promise(resolve => { child.on('error', () => resolve(1)); child.on('close', code => resolve(code)) })
            await pipeline(fs.createReadStream(file, { start: 21, end: size - 17 }), decrypt(), child.stdin)
            if (await completed !== 0) throw Error('pg_restore falló; copia local no validada')
            console.log(JSON.stringify({ restoredLocal: 'voz_stage6432_restore', authenticatedBeforeRestore: true }))
        } else if (command === 'decrypt') await pipeline(fs.createReadStream(file, { start: 21, end: size - 17 }), decrypt(), process.stdout)
        else console.log(JSON.stringify({ sha256: true, gcmAuthenticated: true, recoveredWithoutDpapi: true }))
        key.fill(0)
        return
    }
    throw Error('Comandos: self-test, init-recovery, backup, verify, decrypt. Consultar el runbook antes de ejecutar.')
}
main().catch(() => { console.error('Operación de respaldo/recuperación fallida; no se considera un respaldo verificado. Revisar requisitos sin publicar secretos.'); process.exitCode = 1 })
