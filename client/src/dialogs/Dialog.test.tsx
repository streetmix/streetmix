import { waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'

import { render } from '~/test/helpers/render.js'
import { Dialog } from './Dialog.js'

/* eslint-disable formatjs/no-literal-string-in-jsx */

describe('Dialog', () => {
  it('marks the dialog as modal and focuses the dismiss button', () => {
    const { getByRole } = render(<Dialog>{() => <>foo</>}</Dialog>)

    expect(getByRole('dialog')).toHaveAttribute('aria-modal', 'true')
    expect(getByRole('button', { name: 'Dismiss' })).toHaveFocus()
  })

  it('keeps Tab and Shift+Tab inside the dialog', async () => {
    const user = userEvent.setup()
    const { getByRole } = render(
      <>
        <button>Outside</button>
        <Dialog>
          {() => (
            <>
              <button>Continue</button>
              <button disabled>Unavailable</button>
              <button tabIndex={-1}>Skip</button>
            </>
          )}
        </Dialog>
      </>
    )

    const dismiss = getByRole('button', { name: 'Dismiss' })
    const next = getByRole('button', { name: 'Continue' })

    await user.tab()
    expect(next).toHaveFocus()
    await user.tab()
    expect(dismiss).toHaveFocus()
    await user.tab({ shift: true })
    expect(next).toHaveFocus()
  })

  it('preserves child autofocus and returns focus to the opener on close', async () => {
    const user = userEvent.setup()
    const { getByRole, rerender } = render(<button>Open</button>)
    const opener = getByRole('button')
    opener.focus()

    rerender(
      <>
        <button>Open</button>
        <Dialog>{() => <input autoFocus />}</Dialog>
      </>
    )
    expect(getByRole('textbox')).toHaveFocus()

    await user.click(getByRole('button', { name: 'Dismiss' }))
    await waitFor(() => expect(opener).toHaveFocus())
  })

  // These can't be tested right now because it CSSTransition is mocked
  // and does not actually call onExited when animating out. We might
  // not be able to test this until clearDialogs() is not tied to dialog
  // animation
  it.todo('closes the dialog when the backdrop is clicked')
  it.todo('closes the dialog box when "escape" is pressed')
  it.todo('closes the dialog box when the "x" button is pressed')
})
