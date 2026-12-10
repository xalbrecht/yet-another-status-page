import React from 'react'
import { Button } from '@payloadcms/ui'
import { isLocalLoginDisabled, isOIDCEnabled } from '@/lib/oidc'
import { ta } from '@/lib/i18n/admin'
import './SSOLoginButton.scss'

// Error codes set by failureRedirect in src/lib/oidc.ts
// Die Texte werden erst beim Rendern aufgelöst, damit sie der gewählten Sprache folgen.
const ERROR_MESSAGES: Record<string, () => string> = {
  login_failed: () => ta('Single sign-on failed. Please try again.'),
  access_denied: () => ta('Your account is not allowed to access this status page.'),
  provider_error: () => ta('The identity provider could not be reached. Please try again later.'),
}

const AUTHORIZE_PATH = '/api/users/oauth/authorize'

type Props = {
  searchParams?: Record<string, string | string[] | undefined>
}

/**
 * Rendered above the login form (admin.components.beforeLogin).
 * Explains why a single sign-on attempt was sent back to the login page.
 */
export const SSOLoginError: React.FC<Props> = ({ searchParams }) => {
  if (!isOIDCEnabled()) {
    return null
  }

  const errorParam = searchParams?.error
  const errorCode = Array.isArray(errorParam) ? errorParam[0] : errorParam
  const message = errorCode && Object.hasOwn(ERROR_MESSAGES, errorCode) ? ERROR_MESSAGES[errorCode]() : undefined
  if (!message) {
    return null
  }

  return (
    <div className="sso-login-error" role="alert">
      {message}
    </div>
  )
}

/**
 * Rendered below the login form (admin.components.afterLogin).
 * Starts the OIDC flow; the only sign-in option when local login is disabled.
 */
export const SSOLoginButton: React.FC = () => {
  if (!isOIDCEnabled()) {
    return null
  }

  const label = process.env.OIDC_BUTTON_LABEL?.trim() || ta('Sign in with SSO')
  const showDivider = !isLocalLoginDisabled()

  return (
    <div className="sso-login">
      {showDivider && (
        <div className="sso-login__divider" aria-hidden="true">
          <span>{ta('or')}</span>
        </div>
      )}
      {/* Plain anchor: the authorize route answers with a redirect to the provider */}
      <Button
        buttonStyle={showDivider ? 'secondary' : 'primary'}
        className="sso-login__button"
        el="anchor"
        size="large"
        url={AUTHORIZE_PATH}
      >
        {label}
      </Button>
    </div>
  )
}
