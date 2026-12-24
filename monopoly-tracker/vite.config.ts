import { networkInterfaces } from 'node:os'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/** So the QR codes made at localhost point phones at this computer instead. */
const lanAddress = () => {
  const all = Object.values(networkInterfaces()).flatMap((list) => list ?? [])
  const found = all.filter((a) => a.family === 'IPv4' && !a.internal).map((a) => a.address)
  return found.find((a) => a.startsWith('192.168.')) ?? found.find((a) => a.startsWith('10.')) ?? found[0] ?? ''
}

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  plugins: [react()],
  define: { __LAN_ADDRESS__: JSON.stringify(command === 'serve' ? lanAddress() : '') },
}))
