import { useEffect } from 'react'

// Puts the page on the M1 canvas while a screen is up (index.css, body.today-canvas).
export function useM1Canvas() {
  useEffect(() => {
    document.body.classList.add('today-canvas')
    return () => document.body.classList.remove('today-canvas')
  }, [])
}
