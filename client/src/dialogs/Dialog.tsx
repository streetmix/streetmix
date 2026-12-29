/**
 * Dialog
 *
 * These things are actually modals, since they block the main window.
 * They're positioned over everything else in the app and will prevent
 * interaction with the rest of the app until it's closed.
 *
 * Clicking on the modal's backdrop will automatically close the modal.
 * We used to have dialogs that prevented this form of closing, but
 * they're not used anymore, so this functionality has been removed.
 * Modals that behave differently from each other is probably not a
 * great idea.
 *
 * Only one modal window is shown at a time. Nested modals aren't supported.
 */
import { useState, useEffect, useRef } from 'react'
import { useDispatch } from 'react-redux'
import { FocusScope } from '@radix-ui/react-focus-scope'
import { CSSTransition } from 'react-transition-group'

import { CloseButton } from '../ui/CloseButton.js'
import { useOnClickOutside } from '../ui/useOnClickOutside.js'
import { clearDialogs } from '../store/slices/dialogs.js'
import { registerKeypress, deregisterKeypress } from '../app/keypress.js'
import './Dialog.css'

type CloseFunction = () => void
interface DialogProps {
  children: (arg: CloseFunction) => React.ReactElement
}

export function Dialog({ children }: DialogProps) {
  // Appear state controls transition in/out
  const dialogEl = useRef<HTMLDivElement>(null)
  const nodeRef = useRef(null)
  const [appear, setAppear] = useState(true)
  const dispatch = useDispatch()

  // A child may autofocus before FocusScope sees the element that opened us.
  const [opener] = useState(() => document.activeElement)

  function restoreFocus(event: Event): void {
    if (opener instanceof HTMLElement && opener.isConnected) {
      event.preventDefault()
      opener.focus({ preventScroll: true })
    }
  }

  // Set up handler to close dialogs when clicking outside of it
  useOnClickOutside(dialogEl, handleClose)

  // Set up keypress listener to close dialogs if open
  useEffect(() => {
    registerKeypress('esc', handleClose)

    return () => {
      deregisterKeypress('esc', handleClose)
    }
  }, [])

  // On "close", we animate the dialog out
  function handleClose(): void {
    setAppear(false)
  }

  // When the animation is complete, then we clear dialog state
  function handleExit(): void {
    dispatch(clearDialogs())
  }

  return (
    <CSSTransition
      appear
      in={appear}
      timeout={80}
      classNames="dialog-transition"
      onExited={handleExit}
      nodeRef={nodeRef}
    >
      <div className="dialog-box-container" ref={nodeRef}>
        <div className="dialog-box-backdrop" />
        <div className="dialog-box-display-area">
          <FocusScope
            className="dialog-box"
            role="dialog"
            aria-modal="true"
            ref={dialogEl}
            trapped
            loop
            onUnmountAutoFocus={restoreFocus}
          >
            <CloseButton onClick={handleClose} />
            {children(handleClose)}
          </FocusScope>
        </div>
      </div>
    </CSSTransition>
  )
}
