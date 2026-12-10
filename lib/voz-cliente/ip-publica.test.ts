import assert from 'node:assert/strict'
import test from 'node:test'
import { ipPublica } from './ip-publica'

test('Railway ignora X-Forwarded-For aportado por el cliente', () => {
    const headers = new Headers({ 'x-real-ip': '198.51.100.10', 'x-forwarded-for': '203.0.113.1, 203.0.113.2' })
    assert.equal(ipPublica(headers, true), '198.51.100.10')
    headers.delete('x-real-ip')
    assert.equal(ipPublica(headers, true), 'desconocida')
    assert.equal(ipPublica(headers, false), '203.0.113.2')
})
