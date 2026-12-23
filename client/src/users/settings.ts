import { debounce } from 'es-toolkit'

import type { UserSettings } from '~/src/types/index.js'
import { MODES, getMode } from '../app/mode.js'
import store, { observeStore, type RootState } from '../store'
import { updateSettings, type SettingsState } from '../store/slices/settings.js'
import { setAppFlags } from '../store/slices/app.js'
import { putUserSettings } from '../util/api.js'
import { getSignInData, isSignedIn } from './authentication.js'

const LOCAL_STORAGE_SETTINGS_ID = 'settings'
const SAVE_SETTINGS_DELAY = 500
const LAST_STREET_FIELDS: (keyof SettingsState)[] = [
  'lastStreetId',
  'lastStreetNamespacedId',
  'lastStreetCreatorId',
]

function readLocalSettings(): Partial<UserSettings> {
  const stored = window.localStorage.getItem(LOCAL_STORAGE_SETTINGS_ID)
  const settings = stored === null ? {} : JSON.parse(stored)
  if (
    settings !== null &&
    (typeof settings !== 'object' || Array.isArray(settings))
  ) {
    throw new TypeError('Stored settings must be an object')
  }
  return settings ?? {}
}

export function loadSettings() {
  // Get server settings.
  let serverSettings: Partial<UserSettings> = {}
  const signInData = getSignInData()
  if (isSignedIn() && signInData?.details) {
    serverSettings = signInData.details.data
  }

  // Get local settings.
  // Skip this if localStorage is corrupted
  let localSettings: Partial<UserSettings> = {}
  try {
    localSettings = readLocalSettings()
  } catch (err) {
    console.error(err)
  }

  // Merge settings to a new object. Server settings take priority and will
  // overwrite local settings.
  const settings = Object.assign({}, localSettings, serverSettings)

  // If `units` setting uses a legacy value, change it to `0`
  // @ts-expect-error `units` value of 2 is deprecated.
  if (settings.units === 2) {
    settings.units = 0
  }

  // Except for last street settings -- if we've just signed in, local settings
  // take priority.
  const currentMode = getMode()
  if (currentMode === MODES.JUST_SIGNED_IN) {
    settings.lastStreetId = localSettings.lastStreetId
    settings.lastStreetNamespacedId = localSettings.lastStreetNamespacedId
    settings.lastStreetCreatorId = localSettings.lastStreetCreatorId
  }

  // This is a temporary value used only for the "fetch last street"
  // functionality (this can happen either through the welcome panel)
  // or the /copy-last convenience URL.

  store.dispatch(
    setAppFlags({
      priorLastStreetId: settings.lastStreetId,
    })
  )

  // Update our application state.
  store.dispatch(updateSettings(settings))
}

/**
 * Save settings to LocalStorage. This should only be called after the settings
 * reducer has updated. This is meant to mirror application state that
 * should persist across browser sessions and even different users.
 *
 * @param {Object} settings
 */
function saveSettingsLocally(settings: UserSettings) {
  try {
    window.localStorage.setItem(
      LOCAL_STORAGE_SETTINGS_ID,
      JSON.stringify(settings)
    )
  } catch (err) {
    // Ignore localstorage write errors.
  }
}

function saveSettingsToServer(settings: UserSettings) {
  if (!isSignedIn() || store.getState().errors.abortEverything) {
    return
  }

  const userId = getSignInData()?.userId
  if (userId !== undefined) {
    putUserSettings(userId, { data: settings })
  }
}

function persistSettingsToBackends(settings: UserSettings) {
  // Mirror the settings to local storage (so they persist across browser
  // sessions) and also to the server (to a user account, if the user is
  // signed in).
  saveSettingsLocally(settings)
  saveSettingsToServer(settings)
}

/**
 * Use an observer model to set localstorage (a Redux pattern)
 *
 * Similar to:
 * https://egghead.io/lessons/javascript-redux-persisting-the-state-to-the-local-storage
 * https://twitter.com/dan_abramov/status/703684128416333825
 *
 * Changes are debounced to avoid persisting each intermediate value.
 */
export function initSettingsStoreObserver() {
  const select = (state: RootState) => state.settings
  let previousSettings = select(store.getState())
  let saveFullSettings = false

  const persist = debounce((settings: SettingsState) => {
    if (saveFullSettings) {
      saveFullSettings = false
      persistSettingsToBackends(settings)
      return
    }

    // Focus and last-street updates must not restore this tab's stale preferences.
    // Read the shared snapshot at save time, not when the debounce was scheduled.
    let localSettings: Partial<UserSettings>
    try {
      localSettings = readLocalSettings()
    } catch {
      // Without a readable snapshot, don't mirror stale preferences to the account.
      return
    }

    const { lastStreetId, lastStreetNamespacedId, lastStreetCreatorId } =
      settings
    persistSettingsToBackends({
      ...settings,
      ...localSettings,
      lastStreetId,
      lastStreetNamespacedId,
      lastStreetCreatorId,
    })
  }, SAVE_SETTINGS_DELAY)

  return observeStore<SettingsState>(select, (settings) => {
    // Keep the initial sync and real preference edits as full saves, including
    // when a focus event is queued during the same debounce window.
    const keys = Object.keys(settings) as (keyof SettingsState)[]
    saveFullSettings ||=
      settings === previousSettings ||
      keys.some(
        (key) =>
          !LAST_STREET_FIELDS.includes(key) &&
          settings[key] !== previousSettings[key]
      )
    previousSettings = settings
    persist(settings)
  })
}
