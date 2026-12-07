import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': {
        target: 'https://api.kevalontechnology.com',
        changeOrigin: true,
        secure: true,
        configure(proxy) {
          proxy.on('proxyReq', (proxyReq) => {
            proxyReq.setHeader('Origin', 'https://crm.kevalontechnology.com');
          });
        }
      },
      '/cld-api': {
        target: 'https://api.cloudinary.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/cld-api/, ''),
        headers: {
          Authorization: 'Basic ' + Buffer.from('736137837225317:IHu_UDOyaodGqTUdWO2SwLzFRGA').toString('base64')
        }
      }
    }
  }
})

