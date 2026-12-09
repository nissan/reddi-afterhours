// Serves /.well-known/assetlinks.json with Content-Type exactly "application/json".
// Vercel's static hosting adds "; charset=utf-8", and the Solana Mobile verifier
// (com.solanamobile:digital-asset-links-android, URISourceVerifier.loadDocument)
// rejects anything but the exact string, so wallets showed "Verification failed" (#45).
const assetLinks = [
  {
    relation: ['delegate_permission/common.handle_all_urls'],
    target: {
      namespace: 'android_app',
      package_name: 'tech.reddi.afterhours',
      sha256_cert_fingerprints: [
        'BF:AA:30:9F:C4:6D:44:9F:0C:84:C2:F2:2D:23:79:BD:07:D8:AE:B8:CE:1B:E7:43:8D:59:05:0E:D5:67:D4:5B',
      ],
    },
  },
]
const body = JSON.stringify(assetLinks, null, 2) + '\n'

module.exports = (req, res) => {
  res.statusCode = 200
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Cache-Control', 'public, max-age=300')
  res.end(body)
}
