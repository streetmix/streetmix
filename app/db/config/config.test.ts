import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/logger.ts', () => ({ logger: { debug: vi.fn() } }))

const PEM = '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n'

async function loadProductionSsl (): Promise<unknown> {
  vi.resetModules()
  vi.stubEnv('NODE_ENV', 'production')
  const { default: config } = await import('./config.ts')
  return config.production.dialectOptions?.ssl
}

describe('production database SSL options', () => {
  beforeEach(() => {
    vi.stubEnv('DATABASE_URL', 'postgres://localhost/test')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('keeps the existing Heroku behavior when no CA is configured', async () => {
    vi.stubEnv('DATABASE_SSL_CA', '')
    expect(await loadProductionSsl()).toEqual({ rejectUnauthorized: false })
  })

  it('verifies the server certificate when DATABASE_SSL_CA is set', async () => {
    vi.stubEnv('DATABASE_SSL_CA', PEM)
    expect(await loadProductionSsl()).toEqual({
      rejectUnauthorized: true,
      ca: PEM,
    })
  })
})
