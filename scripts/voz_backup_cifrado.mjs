// Herramienta manual: ninguna operación se ejecuta desde npm start o Railway.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { pipeline } from 'node:stream/promises'
import { validarDestino } from './voz_preflight_migraciones.mjs'
import { cifrarArchivo, autenticarArchivo, verificarPar, argumentosRestauracion } from './voz_backup_core.mjs'
const MAGIC = Buffer.from('SC6421GCM') // Formato AES-256-GCM de 6.4.2.
const ROOT = 'C:\\Backups\\SantaCatalina\\VozCliente'
const arg = key => process.argv[process.argv.indexOf(key) + 1]
const has = key => process.argv.includes(key)
let etapa = 'argumentos'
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
        etapa = 'generacion_recuperacion'
        for (const name of ['recovery-public.pem', 'recovery-private.encrypted.pem']) if (fs.existsSync(path.join(ROOT, name))) throw Error('Archivo de recuperación ya existente')
        const keys = pair(password())
        verificarPar(keys.publicKey, keys.privateKey, password())
        fs.writeFileSync(path.join(ROOT, 'recovery-public.pem'), keys.publicKey, { flag: 'wx' })
        fs.writeFileSync(path.join(ROOT, 'recovery-private.encrypted.pem'), keys.privateKey, { flag: 'wx' })
        console.log('Clave privada PKCS#8 cifrada creada; custodiar copia externa y contraseña por canales separados.')
        return
    }
    if (command === 'backup') {
        if (!has('--authorize-backup') || !has('--permissions-verified') || !has('--offline-recovery-verified')) throw Error('Faltan confirmaciones previas del runbook')
        etapa = 'destino_antes_de_generar_archivos'
        const envFile = arg('--env-file')
        if (!has('--env-file') || !envFile) throw Error('Indicá explícitamente el archivo de conexión')
        const line = fs.readFileSync(envFile, 'utf8').split(/\r?\n/).find(value => value.startsWith('DATABASE_URL='))
        if (!line) throw Error('No hay DATABASE_URL en el archivo indicado')
        const url = new URL(line.slice(13).trim().replace(/^['"]|['"]$/g, ''))
        validarDestino(url.href, { host: has('--expected-host') && arg('--expected-host'), port: has('--expected-port') && arg('--expected-port'), database: has('--expected-database') && arg('--expected-database') })
        if (process.platform !== 'win32') throw Error('El destino autorizado del backup requiere Windows')
        if (fs.statfsSync(ROOT).bavail * fs.statfsSync(ROOT).bsize < 2 * 1024 ** 3) throw Error('Se requieren al menos 2 GiB libres')
        etapa = 'correspondencia_claves'
        if (!has('--private-key')) throw Error('Indicá la copia externa de la clave privada cifrada')
        const publicKey = fs.readFileSync(path.join(ROOT, 'recovery-public.pem'))
        const parsedKey = crypto.createPublicKey(publicKey)
        if (parsedKey.asymmetricKeyType !== 'rsa' || parsedKey.asymmetricKeyDetails.modulusLength < 3072) throw Error('Clave RSA insuficiente')
        verificarPar(publicKey, fs.readFileSync(arg('--private-key')), password())
        const file = path.join(ROOT, 'voz-produccion-' + new Date().toISOString().replace(/[:.]/g, '-') + '.dump.aes256gcm')
        const env = { ...process.env, PGHOST: url.hostname, PGPORT: url.port || '5432', PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: url.pathname.slice(1), PGSSLMODE: url.searchParams.get('sslmode') || 'prefer' }
        etapa = 'pg_dump_cifrado'
        delete env.VOZ_BACKUP_RECOVERY_PASSWORD
        const child = spawn('docker', ['run', '--rm', '-e', 'PGHOST', '-e', 'PGPORT', '-e', 'PGUSER', '-e', 'PGPASSWORD', '-e', 'PGDATABASE', '-e', 'PGSSLMODE', 'postgres:17-alpine', 'pg_dump', '--format=custom', '--no-password'], { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
        child.stderr.resume() // No imprimir mensajes que puedan contener conexión.
        const completed = new Promise(resolve => { child.on('error', () => resolve(1)); child.on('close', code => resolve(code)) })
        const result = await cifrarArchivo({ file, publicKey, source: child.stdout, completed })
        console.log(JSON.stringify({ file: path.basename(file), ...result, complete: true }))
        return
    }
    if (command === 'verify' || command === 'decrypt' || command === 'restore-local') {
        etapa = 'hash_clave_y_autenticacion_gcm'
        const file = arg('--file')
        if (!has('--file') || !file) throw Error('Indicá --file')
        const { key, size, decrypt } = await autenticarArchivo({ file, privateKey: fs.readFileSync(arg('--private-key')), passphrase: password() })
        if (command === 'restore-local') {
            etapa = 'destino_restauracion_local'
            if (!has('--authorize-local-restore')) throw Error('Restauración no autorizada')
            const database = arg('--database'), args = argumentosRestauracion(database)
            const empty = spawnSync('docker', ['exec', 'codex-voz-stage621-pg', 'psql', '-U', 'postgres', '-d', database, '-Atc', "SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema')"], { encoding: 'utf8', windowsHide: true })
            if (empty.status !== 0 || empty.stdout.trim() !== '0') throw Error('La base local debe existir y estar vacía; no se sobrescriben datos')
            etapa = 'pg_restore_atomico'
            const child = spawn('docker', args, { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true })
            child.stderr.resume()
            const completed = new Promise(resolve => { child.on('error', () => resolve(1)); child.on('close', code => resolve(code)) })
            await pipeline(fs.createReadStream(file, { start: 21, end: size - 17 }), decrypt(), child.stdin)
            if (await completed !== 0) throw Error('pg_restore falló; copia local no validada')
            console.log(JSON.stringify({ restoredLocal: database, authenticatedBeforeRestore: true, singleTransaction: true }))
        } else if (command === 'decrypt') await pipeline(fs.createReadStream(file, { start: 21, end: size - 17 }), decrypt(), process.stdout)
        else console.log(JSON.stringify({ sha256: true, gcmAuthenticated: true, recoveredWithoutDpapi: true }))
        key.fill(0)
        return
    }
    throw Error('Comandos: self-test, init-recovery, backup, verify, decrypt. Consultar el runbook antes de ejecutar.')
}
main().catch(error => {
    const conocidos = new Set(['NO_GO_DESTINO', 'ARCHIVO_EXISTENTE', 'PG_DUMP_FALLO', 'RESPALDO_INCOMPLETO', 'SHA256_INCORRECTO', 'FORMATO_INVALIDO', 'CLAVE_NO_CORRESPONDE', 'CLAVES_NO_CORRESPONDEN', 'GCM_NO_AUTENTICADO', 'DESTINO_RESTAURACION_NO_AUTORIZADO'])
    const codigo = conocidos.has(error.message) ? error.message : ['ENOENT', 'EACCES'].includes(error.code) ? 'ARCHIVO_NO_DISPONIBLE' : 'OPERACION_NO_COMPLETADA'
    console.error(JSON.stringify({ ok: false, etapa, codigo, error: 'Los parciales o archivos sin marcador COMPLETE no son respaldos válidos.' }))
    process.exitCode = 1
})
