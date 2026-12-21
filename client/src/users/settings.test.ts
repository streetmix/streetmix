import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SettingsState } from '../store/slices/settings'

const { saveToAccount, verifyStreet, isSignedIn, getSignInData } = vi.hoisted(
  () => ({
    saveToAccount: vi.fn(),
    verifyStreet: vi.fn(),
    isSignedIn: vi.fn(),
    getSignInData: vi.fn(),
  })
)

vi.mock('./authentication.js', () => ({ isSignedIn, getSignInData }))
vi.mock('../util/api.js', () => ({ putUserSettings: saveToAccount }))
vi.mock('../streets/xhr.js', () => ({
  fetchStreetForVerification: verifyStreet,
}))

const streetA = {
  lastStreetId: 'street-a',
  lastStreetNamespacedId: 11,
  lastStreetCreatorId: 'author-a',
}
const streetB = {
  lastStreetId: 'street-b',
  lastStreetNamespacedId: 22,
  lastStreetCreatorId: null,
}

const observers: Array<() => void> = []

async function openTab(
  street: Partial<SettingsState> = {},
  fromAccount = false
) {
  // Each tab has its own Redux store but shares the origin's localStorage.
  vi.resetModules()
  const { default: store } = await import('../store')
  const { updateSettings, setUserUnits, setUserColorMode } =
    await import('../store/slices/settings.js')
  const { everythingLoaded } = await import('../store/slices/app.js')
  const { onWindowFocus } = await import('../app/event_handlers/focus.js')
  const { initSettingsStoreObserver, loadSettings } = await import('./settings')
  store.dispatch(updateSettings({ units: 0, ...street }))
  if (fromAccount) loadSettings()
  observers.push(initSettingsStoreObserver())
  if (fromAccount) store.dispatch(everythingLoaded())
  return {
    store,
    updateSettings,
    setUserUnits,
    setUserColorMode,
    onWindowFocus,
    loadSettings,
  }
}

function savedSettings() {
  return JSON.parse(window.localStorage.getItem('settings') ?? '{}')
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  window.localStorage.clear()
  isSignedIn.mockReturnValue(false)
  getSignInData.mockReturnValue(undefined)
})

afterEach(() => {
  observers.splice(0).forEach((unsubscribe) => unsubscribe())
  vi.useRealTimers()
})

describe('persisting settings across tabs', () => {
  it.each([false, true])(
    'keeps the newer preferences when a stale tab gains focus (signed in: %s)',
    async (signedIn) => {
      isSignedIn.mockReturnValue(signedIn)
      if (signedIn) getSignInData.mockReturnValue({ userId: 'local-test-user' })
      const first = await openTab(streetA)
      const second = await openTab(streetB)

      second.store.dispatch(second.setUserUnits(1))
      second.store.dispatch(
        second.updateSettings({ saveAsImageStreetName: true })
      )
      await vi.advanceTimersByTimeAsync(500)
      expect(savedSettings()).toMatchObject({
        ...streetB,
        units: 1,
        saveAsImageStreetName: true,
      })
      expect(first.store.getState().settings.units).toBe(0)

      first.onWindowFocus()
      expect(verifyStreet).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(500)
      expect(savedSettings()).toMatchObject({
        ...streetA,
        units: 1,
        saveAsImageStreetName: true,
      })

      if (signedIn) {
        expect(saveToAccount).toHaveBeenNthCalledWith(2, 'local-test-user', {
          data: expect.objectContaining({
            ...streetA,
            units: 1,
            saveAsImageStreetName: true,
          }),
        })
        getSignInData.mockReturnValue({
          userId: 'local-test-user',
          details: { data: saveToAccount.mock.calls[1][1].data },
        })
      } else {
        expect(saveToAccount).not.toHaveBeenCalled()
      }
      const reopened = await openTab()
      reopened.loadSettings()
      expect(reopened.store.getState().app.priorLastStreetId).toBe('street-a')
      expect(reopened.store.getState().settings.units).toBe(1)
    }
  )

  it('reads settings at save time even if verification also updates the street', async () => {
    const first = await openTab(streetA)
    const second = await openTab(streetB)
    const updatedStreet = { ...streetA, lastStreetCreatorId: 'updated-author' }

    second.store.dispatch(second.setUserUnits(1))
    await vi.advanceTimersByTimeAsync(100)
    verifyStreet.mockImplementationOnce(() => {
      first.store.dispatch(first.updateSettings(updatedStreet))
    })
    first.onWindowFocus()
    await vi.advanceTimersByTimeAsync(500)

    expect(savedSettings()).toMatchObject({ ...updatedStreet, units: 1 })
  })

  it('does not discard a preference edit when refocusing the same tab', async () => {
    const first = await openTab(streetA)
    window.localStorage.setItem('settings', JSON.stringify({ units: 0 }))
    first.store.dispatch(first.setUserUnits(1))
    first.store.dispatch(first.setUserColorMode('dark'))

    first.onWindowFocus()
    await vi.advanceTimersByTimeAsync(500)

    expect(savedSettings()).toMatchObject({
      ...streetA,
      colorMode: 'dark',
      units: 1,
    })
  })

  it('keeps the account preferences authoritative on initial load', async () => {
    window.localStorage.setItem('settings', JSON.stringify({ units: 0 }))
    isSignedIn.mockReturnValue(true)
    getSignInData.mockReturnValue({
      userId: 'local-test-user',
      details: { data: { ...streetB, units: 1 } },
    })

    await openTab({}, true)
    await vi.advanceTimersByTimeAsync(500)

    expect(savedSettings()).toMatchObject({ ...streetB, units: 1 })
    expect(saveToAccount).toHaveBeenCalledWith('local-test-user', {
      data: expect.objectContaining({ ...streetB, units: 1 }),
    })
  })

  it('remembers the last street when there is no local snapshot yet', async () => {
    const first = await openTab(streetA)

    first.onWindowFocus()
    await vi.advanceTimersByTimeAsync(500)

    expect(savedSettings()).toMatchObject(streetA)
  })

  it('does not send an account overwrite from a focus event with malformed local settings', async () => {
    const first = await openTab(streetA)
    isSignedIn.mockReturnValue(true)
    getSignInData.mockReturnValue({ userId: 'local-test-user' })
    window.localStorage.setItem('settings', 'incomplete-json')

    first.onWindowFocus()
    await vi.advanceTimersByTimeAsync(500)

    expect(window.localStorage.getItem('settings')).toBe('incomplete-json')
    expect(saveToAccount).not.toHaveBeenCalled()
  })
})
