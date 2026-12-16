import React from 'react'
import { Link } from 'react-router-dom'
import { Page, PageHead } from '../components/House'

export default function NotFoundPage() {
  return (
    <Page>
      <PageHead label="Not found" title="There’s no page here."
        lede="The link may be old or mistyped. If you think it’s an emergency, call 112.">
        <Link to="/" className="bc-btn bc-btn-ink">Go to Vigil’s front page</Link>
      </PageHead>
    </Page>
  )
}
