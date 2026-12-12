import fs from 'node:fs'
import crypto from 'node:crypto'
import { pipeline } from 'node:stream/promises'
import { Writable } from 'node:stream'
export const MAGIC = Buffer.from('SC6421GCM')
export const fingerprint = key => crypto.createHash('sha256').update(crypto.createPublicKey(key).export({ type: 'spki', format: 'der' })).digest('hex')
export async function fileHash(file) {
    const hash = crypto.createHash('sha256')
    for await (const chunk of fs.createReadStream(file)) hash.update(chunk)
    return hash.digest('hex')
}
export function verificarPar(publicKey, privateKey, passphrase) {
    const privateObject = crypto.createPrivateKey({ key: privateKey, passphrase })
    if (fingerprint(publicKey) !== fingerprint(privateObject)) throw Error('CLAVES_NO_CORRESPONDEN')
    return privateObject
}
export async function cifrarArchivo({ file, publicKey, source, completed = Promise.resolve(0) }) {
    for (const suffix of ['', '.key.rsa.json', '.sha256', '.complete.json', '.partial', '.key.rsa.json.partial', '.sha256.partial']) if (fs.existsSync(file + suffix)) throw Error('ARCHIVO_EXISTENTE')
    const key = crypto.randomBytes(32), iv = crypto.randomBytes(12)
    try {
        const wrappedKey = crypto.publicEncrypt({ key: publicKey, oaepHash: 'sha256', padding: crypto.constants.RSA_PKCS1_OAEP_PADDING }, key)
        fs.writeFileSync(file + '.key.rsa.json.partial', JSON.stringify({ algorithm: 'RSA-OAEP-SHA256', wrappedKey: wrappedKey.toString('base64'), recipientSha256: fingerprint(publicKey) }), { flag: 'wx' })
        const out = fs.createWriteStream(file + '.partial', { flags: 'wx' })
        out.write(MAGIC); out.write(iv)
        const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
        await pipeline(source, cipher, out)
        if (await completed !== 0) throw Error('PG_DUMP_FALLO')
        fs.appendFileSync(file + '.partial', cipher.getAuthTag())
        const hash = await fileHash(file + '.partial')
        fs.writeFileSync(file + '.sha256.partial', hash + '\n', { flag: 'wx' })
        fs.renameSync(file + '.key.rsa.json.partial', file + '.key.rsa.json')
        fs.renameSync(file + '.sha256.partial', file + '.sha256')
        fs.renameSync(file + '.partial', file)
        // Último paso: verify exige este marcador, aun si hubo un corte al promover.
        fs.writeFileSync(file + '.complete.json', JSON.stringify({ version: 1, status: 'COMPLETE', sha256: hash, recipientSha256: fingerprint(publicKey) }), { flag: 'wx' })
        return { sha256: hash, bytes: fs.statSync(file).size }
    } finally { key.fill(0) }
}
export async function autenticarArchivo({ file, privateKey, passphrase }) {
    const complete = JSON.parse(fs.readFileSync(file + '.complete.json', 'utf8'))
    if (complete.version !== 1 || complete.status !== 'COMPLETE') throw Error('RESPALDO_INCOMPLETO')
    const actual = await fileHash(file)
    if (actual !== complete.sha256 || actual !== fs.readFileSync(file + '.sha256', 'utf8').trim()) throw Error('SHA256_INCORRECTO')
    const size = fs.statSync(file).size
    if (size <= 37) throw Error('FORMATO_INVALIDO')
    const header = Buffer.alloc(21), tag = Buffer.alloc(16), fd = fs.openSync(file, 'r')
    try { fs.readSync(fd, header, 0, 21, 0); fs.readSync(fd, tag, 0, 16, size - 16) } finally { fs.closeSync(fd) }
    if (!header.subarray(0, 9).equals(MAGIC)) throw Error('FORMATO_INVALIDO')
    const metadata = JSON.parse(fs.readFileSync(file + '.key.rsa.json', 'utf8'))
    const privateObject = crypto.createPrivateKey({ key: privateKey, passphrase })
    const recipient = fingerprint(privateObject)
    if (metadata.algorithm !== 'RSA-OAEP-SHA256' || recipient !== metadata.recipientSha256 || recipient !== complete.recipientSha256) throw Error('CLAVE_NO_CORRESPONDE')
    const key = crypto.privateDecrypt({ key: privateObject, oaepHash: 'sha256', padding: crypto.constants.RSA_PKCS1_OAEP_PADDING }, Buffer.from(metadata.wrappedKey, 'base64'))
    const decrypt = () => { const d = crypto.createDecipheriv('aes-256-gcm', key, header.subarray(9)); d.setAuthTag(tag); return d }
    try { await pipeline(fs.createReadStream(file, { start: 21, end: size - 17 }), decrypt(), new Writable({ write(_chunk, _encoding, callback) { callback() } })) }
    catch { key.fill(0); throw Error('GCM_NO_AUTENTICADO') }
    return { key, size, decrypt }
}
export function argumentosRestauracion(database) {
    if (!['voz_stage6432_restore', 'voz_stage6432_tools_test'].includes(database)) throw Error('DESTINO_RESTAURACION_NO_AUTORIZADO')
    return ['exec', '-i', 'codex-voz-stage621-pg', 'pg_restore', '-U', 'postgres', '--no-owner', '--no-acl', '--exit-on-error', '--single-transaction', '-d', database]
}
