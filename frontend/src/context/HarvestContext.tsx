import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  harvestCartService,
  harvestOrderService,
  round2,
  type HarvestCartLine,
  type HarvestOrder,
} from '@/services/harvestService'
import { useAuth } from '@/context/AuthContext'
import { api } from '@/services/api'

interface HarvestContextValue {
  lines: HarvestCartLine[]
  isLoading: boolean
  addToCart: (listingId: string, quantity?: number) => Promise<void>
  setQuantity: (itemId: string, quantity: number) => Promise<void>
  removeFromCart: (itemId: string) => Promise<void>
  clearCart: () => Promise<void>
  refresh: () => Promise<void>
  /** Number of different crops in the cart (units differ, so quantities aren't summed). */
  itemCount: number
  subtotal: number
  /** Same delivery rule the server applies at checkout (from /config). */
  shippingFee: number
  total: number
  orders: HarvestOrder[]
  isLoadingOrders: boolean
  refreshOrders: () => Promise<void>
}

const HarvestContext = createContext<HarvestContextValue | null>(null)

export function HarvestProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth()
  const [lines, setLines] = useState<HarvestCartLine[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [orders, setOrders] = useState<HarvestOrder[]>([])
  const [isLoadingOrders, setIsLoadingOrders] = useState(false)
  const [config, setConfig] = useState({ platformFee: 0, freeShippingThreshold: 0 })

  const refresh = useCallback(async () => {
    if (!isAuthenticated) {
      setLines([])
      return
    }
    setIsLoading(true)
    try {
      setLines((await harvestCartService.get()).lines)
    } finally {
      setIsLoading(false)
    }
  }, [isAuthenticated])

  const refreshOrders = useCallback(async () => {
    if (!isAuthenticated) {
      setOrders([])
      return
    }
    setIsLoadingOrders(true)
    try {
      const { items } = await harvestOrderService.list({ limit: 50, scope: 'mine' })
      setOrders(items)
    } finally {
      setIsLoadingOrders(false)
    }
  }, [isAuthenticated])

  useEffect(() => {
    refresh().catch(() => {})
    refreshOrders().catch(() => {})
  }, [refresh, refreshOrders])

  useEffect(() => {
    api
      .get('/config')
      .then((res) => {
        const d = res.data?.data
        if (d) setConfig({ platformFee: d.platformFee ?? 0, freeShippingThreshold: d.freeShippingThreshold ?? 0 })
      })
      .catch(() => {})
  }, [])

  const addToCart = useCallback(async (listingId: string, quantity?: number) => {
    setLines((await harvestCartService.addItem(listingId, quantity)).lines)
  }, [])

  const setQuantity = useCallback(async (itemId: string, quantity: number) => {
    setLines((await harvestCartService.updateQuantity(itemId, quantity)).lines)
  }, [])

  const removeFromCart = useCallback(async (itemId: string) => {
    setLines((await harvestCartService.removeItem(itemId)).lines)
  }, [])

  const clearCart = useCallback(async () => {
    setLines((await harvestCartService.clear()).lines)
  }, [])

  const { itemCount, subtotal, shippingFee, total } = useMemo(() => {
    const sub = round2(lines.reduce((sum, l) => sum + l.lineTotal, 0))
    const ship = sub === 0 || sub >= config.freeShippingThreshold ? 0 : config.platformFee
    return { itemCount: lines.length, subtotal: sub, shippingFee: ship, total: round2(sub + ship) }
  }, [lines, config])

  const value = useMemo(
    () => ({
      lines,
      isLoading,
      addToCart,
      setQuantity,
      removeFromCart,
      clearCart,
      refresh,
      itemCount,
      subtotal,
      shippingFee,
      total,
      orders,
      isLoadingOrders,
      refreshOrders,
    }),
    [lines, isLoading, addToCart, setQuantity, removeFromCart, clearCart, refresh, itemCount, subtotal, shippingFee, total, orders, isLoadingOrders, refreshOrders],
  )

  return <HarvestContext.Provider value={value}>{children}</HarvestContext.Provider>
}

export function useHarvest(): HarvestContextValue {
  const ctx = useContext(HarvestContext)
  if (!ctx) throw new Error('useHarvest must be used within a HarvestProvider')
  return ctx
}
