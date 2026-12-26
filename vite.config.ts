import { defineConfig } from 'vite'

// Keep Mermaid's diagram types as lazy imports in the worker.
export default defineConfig({worker: {format: 'es'}})
