import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

// Renders `url` as an inline SVG QR code. Black on white with a quiet zone, so it scans from a screen or a print.
export default function Qr({ url, label }) {
  const [svg, setSvg] = useState('')
  useEffect(() => { let ok = true; QRCode.toString(url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' }).then((s) => ok && setSvg(s)); return () => { ok = false } }, [url])
  return <div className="qr" role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: svg }} />
}
