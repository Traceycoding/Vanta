# Vanta — Render starter (preview 0.1)

A small Node/Express hosted web-fetching preview with the Vanta dashboard.

## Run
- Node.js 20+
- `npm install`
- `npm start`
- Open `http://localhost:10000`

## Render settings
- New > Web Service
- Runtime: Node
- Build command: `npm install`
- Start command: `npm start`

## Important limitations
This is an early preview, not a general-purpose browser or production-ready public proxy. It fetches HTML/text only, disables scripts in returned HTML, and does not fully rewrite links, forms, cookies, or assets. Many modern websites will not work. Do not enter credentials or sensitive information. Before public use, add stronger abuse prevention, monitoring, request quotas, and security review.

The server blocks private/reserved IP destinations and checks DNS results before fetching. This is a starter safeguard, not a guarantee against every DNS-rebinding or proxy-abuse scenario.
