import express from 'express'
import axios from 'axios'

const WEBSITE_URL = process.env.WEBSITE_URL
const PORT = process.env.PORT || 3000

if (!WEBSITE_URL) {
  console.error('WEBSITE_URL environment variable is not set')
  process.exit(1)
}

// Download the page once; this is the "copy" we serve
const fetchWebsite = async (url) => {
  const response = await axios.get(url, { responseType: 'text', timeout: 10000, headers: { 'User-Agent': 'DummySite/1.0 (Kubernetes course exercise)' }, })
  return response.data
}

// Add <base href> so relative links (CSS, images) load from the original site
const addBaseHref = (html, url) => {
  const base = `<base href="${url}">`
  return /<head[^>]*>/i.test(html)
    ? html.replace(/<head[^>]*>/i, (head) => `${head}${base}`)
    : base + html
}

let html
try {
  html = addBaseHref(await fetchWebsite(WEBSITE_URL), WEBSITE_URL)
  console.log(`Fetched ${WEBSITE_URL} (${html.length} bytes)`)
} catch (err) {
  console.error(`Failed to fetch ${WEBSITE_URL}: ${err.message}`)
  process.exit(1)
}

const app = express()

app.get('/', (req, res) => res.type('html').send(html))

app.listen(PORT, () => {
  console.log(`Serving copy of ${WEBSITE_URL} on port ${PORT}`)
})
