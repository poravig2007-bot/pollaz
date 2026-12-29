
import { useEffect, useState } from 'react'
import './App.css'
import { supabase } from './supabase'

type Page = 'home' | 'buy' | 'shop' | 'profile' | 'product' | 'cart' | 'admin'
type AdminProduct = {
  id: string
  brand: string
  model: string
  storage: string | null
  condition: string
  description: string | null
  price: number
  image_urls: string[]
  status: string
  is_featured: boolean
  name: string | null
  image_url: string | null
}

type Product = {
  id: number | string
  name: string
  memory: string
  price: string
  condition: string
  description: string
  emoji: string
  tag: string
  category: string
  image_url: string | null
  image_urls: string[]
}

function App() {
    // Подключение Telegram Mini App
  useEffect(() => {
    const webApp = window.Telegram?.WebApp

    if (!webApp) {
      console.log('POLLAZ открыт в обычном браузере')
      return
    }

    webApp.ready()
    webApp.expand()

    console.log('POLLAZ подключён к Telegram')
    console.log('Платформа:', webApp.platform)
    console.log('Пользователь:', webApp.initDataUnsafe?.user)
  }, [])
  const [adminEmail, setAdminEmail] = useState('')
  const [adminPassword, setAdminPassword] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)
  const [adminLoading, setAdminLoading] = useState(false)
  const [adminError, setAdminError] = useState('')
  const [orders, setOrders] = useState<any[]>([])
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [ordersError, setOrdersError] = useState('')
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null)
  const [adminTab, setAdminTab] = useState<'orders' | 'products'>('orders')
  const [adminProducts, setAdminProducts] = useState<AdminProduct[]>([])
  const [adminProductsLoading, setAdminProductsLoading] = useState(false)
  const [adminProductsError, setAdminProductsError] = useState('')
  const [savingProduct, setSavingProduct] = useState(false)
  const [editingProductId, setEditingProductId] = useState<string | null>(null)
  const [productBrand, setProductBrand] = useState('')
  const [productModel, setProductModel] = useState('')
  const [productStorage, setProductStorage] = useState('')
  const [productCondition, setProductCondition] = useState('Б/у')
  const [productDescription, setProductDescription] = useState('')
  const [productPrice, setProductPrice] = useState('')
  const [productImageUrls, setProductImageUrls] = useState('')
  const [productFiles, setProductFiles] = useState<File[]>([])
  const [productPreviewUrls, setProductPreviewUrls] = useState<string[]>([])
  const [productStatus, setProductStatus] = useState('draft')
  const [productFeatured, setProductFeatured] = useState(false)
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState<Page>('home')
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [selectedImageIndex, setSelectedImageIndex] = useState(0)
  const [isImageZoomOpen, setIsImageZoomOpen] = useState(false)
  const [cart, setCart] = useState<Product[]>([])
  const [telegramUser, setTelegramUser] = useState<{
    id: number
    first_name: string
    username?: string | null
  } | null>(null)
  const [telegramAuthLoading, setTelegramAuthLoading] = useState(true)
  const [telegramAuthError, setTelegramAuthError] = useState('')
  const [customerOrders, setCustomerOrders] = useState<any[]>([])
  const [customerOrdersLoading, setCustomerOrdersLoading] = useState(false)
  const [customerOrdersError, setCustomerOrdersError] = useState('')
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('pollaz_favorites')
      return saved ? JSON.parse(saved) as string[] : []
    } catch {
      return []
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem('pollaz_favorites', JSON.stringify(favoriteIds))
    } catch (error) {
      console.warn('Не удалось сохранить избранное:', error)
    }
  }, [favoriteIds])

  const favoriteProducts = products.filter((product) => favoriteIds.includes(String(product.id)))

  // Проверяем Telegram initData на сервере. initDataUnsafe не используем как источник доверия.
  useEffect(() => {
    let active = true

    async function authenticateTelegram() {
      const initData = window.Telegram?.WebApp?.initData

      if (!initData) {
        if (active) {
          setTelegramAuthError('Откройте POLLAZ через Telegram.')
          setTelegramAuthLoading(false)
        }
        return
      }

      try {
        const { data, error } = await supabase.functions.invoke('telegram-auth', {
          body: { initData },
        })

        if (error) throw error
        if (!data?.success || !data?.user?.id) {
          throw new Error(data?.error || 'Не удалось подтвердить Telegram аккаунт.')
        }

        if (active) {
          setTelegramUser({
            id: Number(data.user.id),
            first_name: data.user.first_name || 'Пользователь',
            username: data.user.username || null,
          })
          setTelegramAuthError('')
        }
      } catch (error: any) {
        console.error('Ошибка авторизации Telegram:', error)
        if (active) {
          setTelegramAuthError(error.message || 'Не удалось подключить Telegram.')
        }
      } finally {
        if (active) setTelegramAuthLoading(false)
      }
    }

    authenticateTelegram()

    return () => {
      active = false
    }
  }, [])

  // Заказы загружаются только для подтверждённого Telegram-пользователя.
  useEffect(() => {
    if (page !== 'profile' || !telegramUser) return

    let active = true

    async function loadCustomerOrders() {
      setCustomerOrdersLoading(true)
      setCustomerOrdersError('')

      try {
        const initData = window.Telegram?.WebApp?.initData
        if (!initData) throw new Error('Откройте POLLAZ через Telegram.')

        const { data, error } = await supabase.functions.invoke('telegram-orders', {
          body: { action: 'list', initData },
        })

        if (error) throw error
        if (!data?.success) {
          throw new Error(data?.error || 'Не удалось загрузить ваши заказы.')
        }

        if (active) setCustomerOrders(Array.isArray(data.orders) ? data.orders : [])
      } catch (error: any) {
        console.error('Ошибка загрузки заказов покупателя:', error)
        if (active) {
          setCustomerOrdersError(error.message || 'Не удалось загрузить ваши заказы.')
        }
      } finally {
        if (active) setCustomerOrdersLoading(false)
      }
    }

    loadCustomerOrders()

    return () => {
      active = false
    }
  }, [page, telegramUser])

  function toggleFavorite(product: Product) {
    const id = String(product.id)
    setFavoriteIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    )
  }

  const [category, setCategory] = useState('Все')
  const [catalogSearch, setCatalogSearch] = useState('')
  const [catalogSort, setCatalogSort] = useState('newest')
  const [buyCategory, setBuyCategory] = useState('Телефон')
  const [model, setModel] = useState('')
  const [contact, setContact] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [orderContact, setOrderContact] = useState('')
  const [deliveryMethod, setDeliveryMethod] = useState('Самовывоз')
  const [deliveryAddress, setDeliveryAddress] = useState('')
  const [orderComment, setOrderComment] = useState('')
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false)
  useEffect(() => {
    const urls = productFiles.map((file) => URL.createObjectURL(file))
    setProductPreviewUrls(urls)

    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [productFiles])

  async function adminLogin() {
  setAdminError('')
  setAdminLoading(true)

  try {
    const { error } = await supabase.auth.signInWithPassword({
      email: adminEmail.trim(),
      password: adminPassword,
    })

    if (error) throw error

    const { data: isAdminUser, error: adminCheckError } =
      await supabase.rpc('is_admin')

    if (adminCheckError || !isAdminUser) {
      await supabase.auth.signOut()
      throw new Error('У вас нет прав администратора')
    }

    setIsAdmin(true)
    setPage('admin')
    setAdminPassword('')
  } catch (error: any) {
    setAdminError(error.message || 'Ошибка входа')
  } finally {
    setAdminLoading(false)
  }
}
  async function loadOrders() {
    setOrdersLoading(true)
    setOrdersError('')

    try {
      const { data: ordersData, error: ordersQueryError } = await supabase
        .from('orders')
        .select('*')

      if (ordersQueryError) throw ordersQueryError

      const orderRows = ordersData || []
      const orderIds = orderRows.map((order: any) => order.id)

      let itemsRows: any[] = []

      if (orderIds.length > 0) {
        const { data: itemsData, error: itemsQueryError } = await supabase
          .from('order_items')
          .select('*')
          .in('order_id', orderIds)

        if (itemsQueryError) throw itemsQueryError
        itemsRows = itemsData || []
      }

      setOrders(
        orderRows.map((order: any) => ({
          ...order,
          items: itemsRows.filter((item: any) => item.order_id === order.id),
        }))
      )
    } catch (error: any) {
    console.error('Ошибка загрузки заказов:', JSON.stringify(error, null, 2))
    console.log('Код ошибки:', error?.code)
    console.log('Сообщение:', error?.message)
    console.log('Детали:', error?.details)
    console.log('Подсказка:', error?.hint)
      setOrdersError(error.message || 'Не удалось загрузить заказы')
    } finally {
      setOrdersLoading(false)
    }
  }

  async function updateOrderStatus(orderId: string, newStatus: string) {
    setUpdatingOrderId(orderId)
    setOrdersError('')

    try {
      const { error } = await supabase
        .from('orders')
        .update({ status: newStatus })
        .eq('id', orderId)

      if (error) throw error

      setOrders((currentOrders) =>
        currentOrders.map((order) =>
          order.id === orderId ? { ...order, status: newStatus } : order
        )
      )
    } catch (error: any) {
      console.error('Ошибка обновления статуса:', error)
      setOrdersError(error.message || 'Не удалось изменить статус заказа')
      await loadOrders()
    } finally {
      setUpdatingOrderId(null)
    }
  }


  async function loadAdminProducts() {
    setAdminProductsLoading(true)
    setAdminProductsError('')
    try {
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .order('created_at', { ascending: false })

      if (error) throw error
      setAdminProducts((data || []).map((item: any) => ({
        id: String(item.id),
        brand: item.brand || '',
        model: item.model || '',
        storage: item.storage || '',
        condition: item.condition || '',
        description: item.description || '',
        price: Number(item.price || 0),
        image_urls: Array.isArray(item.image_urls)
          ? item.image_urls
          : (item.image_url ? [item.image_url] : []),
        status: item.status || 'draft',
        is_featured: Boolean(item.is_featured),
        name: item.name || null,
        image_url: item.image_url || (Array.isArray(item.image_urls) ? item.image_urls[0] : null) || null,
      })))
    } catch (error: any) {
      console.error('Ошибка загрузки товаров админки:', error)
      setAdminProductsError(error.message || 'Не удалось загрузить товары')
    } finally {
      setAdminProductsLoading(false)
    }
  }

  function resetProductForm() {
    setEditingProductId(null)
    setProductBrand('')
    setProductModel('')
    setProductStorage('')
    setProductCondition('Б/у')
    setProductDescription('')
    setProductPrice('')
    setProductImageUrls('')
    setProductFiles([])
    setProductStatus('draft')
    setProductFeatured(false)
  }

  function startEditProduct(product: AdminProduct) {
    setEditingProductId(product.id)
    setProductBrand(product.brand)
    setProductModel(product.model)
    setProductStorage(product.storage || '')
    setProductCondition(product.condition)
    setProductDescription(product.description || '')
    setProductPrice(String(product.price))
    setProductImageUrls(product.image_urls.join('\n'))
    setProductFiles([])
    setProductStatus(product.status)
    setProductFeatured(product.is_featured)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function saveProduct() {
    if (!productBrand.trim() || !productModel.trim() || !productCondition.trim() || !productPrice.trim()) {
      alert('Заполните бренд, модель, состояние и цену.')
      return
    }

    const numericPrice = Number(productPrice.replace(',', '.'))
    if (!Number.isFinite(numericPrice) || numericPrice < 0) {
      alert('Укажите корректную цену.')
      return
    }

    setSavingProduct(true)
    setAdminProductsError('')

    try {
      const imageUrls = productImageUrls
        .split('\n')
        .map((url) => url.trim())
        .filter(Boolean)

      // Upload newly selected images to Supabase Storage.
      const uploadedUrls: string[] = []
      for (const file of productFiles) {
        const extension = file.name.split('.').pop()?.toLowerCase() || 'jpg'
        const safeExtension = extension.replace(/[^a-z0-9]/g, '') || 'jpg'
        const filePath = `${crypto.randomUUID()}.${safeExtension}`

        const { error: uploadError } = await supabase.storage
          .from('product-images')
          .upload(filePath, file, {
            cacheControl: '3600',
            upsert: false,
            contentType: file.type || undefined,
          })

        if (uploadError) throw uploadError

        const { data: publicUrlData } = supabase.storage
          .from('product-images')
          .getPublicUrl(filePath)

        uploadedUrls.push(publicUrlData.publicUrl)
      }

      const allImageUrls = [...imageUrls, ...uploadedUrls]

      const payload = {
        brand: productBrand.trim(),
        model: productModel.trim(),
        name: `${productBrand.trim()} ${productModel.trim()}`.trim(),
        storage: productStorage.trim() || null,
        condition: productCondition.trim(),
        description: productDescription.trim() || null,
        price: numericPrice,
        image_urls: allImageUrls,
        image_url: allImageUrls[0] || null,
        status: productStatus,
        is_available: productStatus === 'available',
        is_featured: productFeatured,
        updated_at: new Date().toISOString(),
      }

      if (editingProductId) {
        const { error } = await supabase
          .from('products')
          .update(payload)
          .eq('id', editingProductId)
        if (error) throw error
      } else {
        const { error } = await supabase
          .from('products')
          .insert(payload)
        if (error) throw error
      }

      resetProductForm()
      await loadAdminProducts()
      // Refresh the public catalog after a product change.
      const { data } = await supabase
        .from('products')
        .select('*')
        .eq('status', 'available')
        .order('created_at', { ascending: false })

      if (data) {
        setProducts(data.map((item: any) => ({
          id: item.id,
          name: item.name || `${item.brand || ''} ${item.model || ''}`.trim(),
          memory: item.storage || '',
          price: `${Number(item.price || 0).toLocaleString('ru-RU')} ₽`,
          condition: item.condition || 'Б/у техника',
          description: item.description || '',
          emoji: String(item.name || item.model || '').toLowerCase().includes('ipad') ? '📲' : '📱',
          tag: 'В наличии',
          category: String(item.category_id || ''),
          image_url: item.image_url || (Array.isArray(item.image_urls) ? item.image_urls[0] : null) || null,
          image_urls: Array.isArray(item.image_urls)
            ? item.image_urls.filter((url: unknown): url is string => typeof url === 'string' && url.trim().length > 0)
            : (item.image_url ? [item.image_url] : []),
        })))
      }
      alert(editingProductId ? 'Товар обновлён.' : 'Товар добавлен.')
    } catch (error: any) {
      console.error('Ошибка сохранения товара:', error)
      setAdminProductsError(error.message || 'Не удалось сохранить товар')
    } finally {
      setSavingProduct(false)
    }
  }

  async function changeProductStatus(product: AdminProduct, status: string) {
    setAdminProductsError('')
    try {
      const { error } = await supabase
        .from('products')
        .update({
          status,
          is_available: status === 'available',
          updated_at: new Date().toISOString(),
        })
        .eq('id', product.id)
      if (error) throw error
      await loadAdminProducts()
      const { data } = await supabase
        .from('products')
        .select('*')
        .eq('status', 'available')
        .order('created_at', { ascending: false })
      if (data) {
        setProducts(data.map((item: any) => ({
          id: item.id,
          name: item.name || `${item.brand || ''} ${item.model || ''}`.trim(),
          memory: item.storage || '',
          price: `${Number(item.price || 0).toLocaleString('ru-RU')} ₽`,
          condition: item.condition || 'Б/у техника',
          description: item.description || '',
          emoji: String(item.name || item.model || '').toLowerCase().includes('ipad') ? '📲' : '📱',
          tag: 'В наличии',
          category: String(item.category_id || ''),
          image_url: item.image_url || (Array.isArray(item.image_urls) ? item.image_urls[0] : null) || null,
          image_urls: Array.isArray(item.image_urls)
            ? item.image_urls.filter((url: unknown): url is string => typeof url === 'string' && url.trim().length > 0)
            : (item.image_url ? [item.image_url] : []),
        })))
      }
    } catch (error: any) {
      setAdminProductsError(error.message || 'Не удалось изменить статус товара')
    }
  }

  async function adminLogout() {
    await supabase.auth.signOut()
    setIsAdmin(false)
    setOrders([])
    setPage('home')
  }

  useEffect(() => {
    if (page === 'admin' && isAdmin) {
      if (adminTab === 'orders') loadOrders()
      if (adminTab === 'products') loadAdminProducts()
    }
  }, [page, isAdmin, adminTab])

  useEffect(() => {
    let active = true

    async function checkAdminSession() {
      const { data: { session } } = await supabase.auth.getSession()

      if (!session) {
        if (active) setIsAdmin(false)
        return
      }

      const { data, error } = await supabase.rpc('is_admin')

      if (!active) return

      if (error || !data) {
        await supabase.auth.signOut()
        setIsAdmin(false)
        return
      }

      setIsAdmin(true)
    }

    checkAdminSession()

    const { data: { subscription } } =
      supabase.auth.onAuthStateChange((event: string) => {        if (event === 'SIGNED_OUT' && active) {
          setIsAdmin(false)
          setPage('home')
        }
      })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])
  useEffect(() => {
    let active = true

    async function loadProducts() {
      setLoading(true)

      const { data, error } = await supabase
        .from('products')
        .select('*')
        .eq('status', 'available')
        .order('created_at', { ascending: false })

      if (!active) return

      if (error) {
        console.error('Ошибка загрузки товаров:', error)
        setProducts([])
        setLoading(false)
        return
      }

      const formattedProducts: Product[] = (data || []).map((item: any) => ({
        id: item.id,
        name: item.name || `${item.brand || ''} ${item.model || ''}`.trim(),
        memory: item.storage || '',
        price: `${Number(item.price || 0).toLocaleString('ru-RU')} ₽`,
        condition: item.condition || 'Б/у техника',
        description: item.description || '',
        emoji: String(item.name || item.model || '').toLowerCase().includes('ipad')
          ? '📲'
          : '📱',
        tag: 'В наличии',
        category: String(item.category_id || ''),
        image_url: item.image_url || (Array.isArray(item.image_urls) ? item.image_urls[0] : null) || null,
        image_urls: Array.isArray(item.image_urls)
          ? item.image_urls.filter((url: unknown): url is string => typeof url === 'string' && url.trim().length > 0)
          : (item.image_url ? [item.image_url] : []),
      }))

      setProducts(formattedProducts)
      setLoading(false)

      console.log('Товары POLLAZ:', formattedProducts)
    }

    loadProducts()

    return () => {
      active = false
    }
  }, [isAdmin])

  const filteredProducts = products
    .filter((product) => {
      const name = product.name.toLowerCase()
      const searchText = catalogSearch.trim().toLowerCase()
      const matchesSearch = !searchText || [
        product.name,
        product.memory,
        product.condition,
        product.description,
      ].some((value) => value.toLowerCase().includes(searchText))

      let matchesCategory = true
      if (category === 'Телефоны') {
        matchesCategory = name.includes('iphone') || name.includes('samsung') ||
          name.includes('xiaomi') || name.includes('телефон') || name.includes('redmi')
      } else if (category === 'Планшеты') {
        matchesCategory = name.includes('ipad') || name.includes('tablet') || name.includes('планшет')
      }

      return matchesSearch && matchesCategory
    })
    .sort((a, b) => {
      const priceA = Number(a.price.replace(/[^0-9]/g, '')) || 0
      const priceB = Number(b.price.replace(/[^0-9]/g, '')) || 0
      if (catalogSort === 'price-asc') return priceA - priceB
      if (catalogSort === 'price-desc') return priceB - priceA
      if (catalogSort === 'name') return a.name.localeCompare(b.name, 'ru')
      return 0
    })

  function openProduct(product: Product) {
    setSelectedProduct(product)
    setSelectedImageIndex(0)
    setIsImageZoomOpen(false)
    setPage('product')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  function addToCart(product: Product) {
    setCart((currentCart) => {
      if (currentCart.some((item) => item.id === product.id)) return currentCart
      return [...currentCart, product]
    })
  }

  const relatedProducts = selectedProduct
    ? products
        .filter((product) => product.id !== selectedProduct.id)
        .filter((product) => product.category === selectedProduct.category || product.name.toLowerCase().includes(selectedProduct.name.split(' ')[0].toLowerCase()))
        .slice(0, 3)
    : []
  async function submitOrder() {
    if (!customerName.trim() || !orderContact.trim()) {
      alert('Заполните имя и контакт!')
      return
    }

    if (cart.length === 0) {
      alert('Корзина пуста!')
      return
    }

    const initData = window.Telegram?.WebApp?.initData
    if (!initData || !telegramUser) {
      alert('Откройте POLLAZ через Telegram и дождитесь подключения аккаунта.')
      return
    }

    if (deliveryMethod === 'Доставка' && !deliveryAddress.trim()) {
      alert('Укажите адрес доставки.')
      return
    }

    setIsSubmittingOrder(true)

    try {
      const { data, error } = await supabase.functions.invoke('telegram-orders', {
        body: {
          action: 'create',
          initData,
          customerName: customerName.trim(),
          contact: orderContact.trim(),
          deliveryMethod,
          deliveryAddress: deliveryAddress.trim(),
          comment: orderComment.trim(),
          items: cart.map((product) => ({
            product_id: String(product.id),
            quantity: 1,
          })),
        },
      })

      if (error) throw error
      if (!data?.success || !data?.orderId) {
        throw new Error(data?.error || 'Не удалось оформить заказ.')
      }

      alert(`Заказ успешно оформлен! Номер: ${data.orderId}`)

      setCart([])
      setCustomerName('')
      setOrderContact('')
      setDeliveryAddress('')
      setOrderComment('')
      setDeliveryMethod('Самовывоз')
      setCustomerOrdersError('')
      setPage('profile')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (error: any) {
      console.error('Ошибка оформления заказа:', error)
      alert(error.message || 'Не удалось оформить заказ')
    } finally {
      setIsSubmittingOrder(false)
    }
  }

  return (
    <div className="app">

      {page === 'admin' && !isAdmin ? (
        <div className="admin-login">
          <div className="admin-login-card">
            <h1>POLLAZ</h1>
            <p>Панель администратора</p>

            <input
              type="email"
              placeholder="Электронная почта"
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
            />

            <input
              type="password"
              placeholder="Пароль"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
            />

            {adminError && (
              <div className="admin-error">{adminError}</div>
            )}

            <button onClick={adminLogin} disabled={adminLoading}>
              {adminLoading ? 'ВХОД...' : 'ВОЙТИ'}
            </button>

            <button
              className="admin-back"
              onClick={() => setPage('home')}
            >
              Назад в магазин
            </button>
          </div>
        </div>
      ) : null}

      <header className="header">
        <div className="logo" onClick={() => setPage('home')}>
          POLLAZ<span>.</span>
        </div>
        <div className="header-status">
          <span className="status-dot"></span>
          ONLINE
        </div>

        <button
          onClick={() => setPage('admin')}
          style={{
            background: '#ff3030',
            color: '#fff',
            border: 'none',
            borderRadius: '8px',
            padding: '9px 12px',
            fontWeight: 700,
            cursor: 'pointer'
          }}
        >
          ADMIN
        </button>
      </header>

      <main className="content">

        {page === 'home' && (
          <>
            <section className="hero">
              <div className="hero-label">POLLAZ ELECTRONICS</div>
              <h1>Техника.<br />Выгодные сделки.</h1>
              <p>Покупаем и продаём смартфоны и планшеты.</p>
              <div className="hero-decoration">P.</div>
              <button className="hero-button" onClick={() => setPage('shop')}>
                Смотреть магазин <span>↗</span>
              </button>
            </section>

            <section className="directions">
              <div className="section-heading">
                <div>
                  <div className="eyebrow">НАШИ УСЛУГИ</div>
                  <h2>Что вас интересует?</h2>
                </div>
              </div>

              <div className="direction-grid">
                <button className="direction-card buy-card" onClick={() => setPage('buy')}>
                  <span className="card-icon">↗</span>
                  <span className="direction-number">01 / BUYBACK</span>
                  <strong>Скупка</strong>
                  <small>Продайте нам свою технику</small>
                  <span className="direction-arrow">→</span>
                </button>

                <button className="direction-card shop-card" onClick={() => setPage('shop')}>
                  <span className="card-icon">⌑</span>
                  <span className="direction-number">02 / SHOP</span>
                  <strong>Магазин</strong>
                  <small>Выберите устройство для себя</small>
                  <span className="direction-arrow">→</span>
                </button>
              </div>
            </section>

            <section className="products-section">
              <div className="section-heading">
                <div>
                  <div className="eyebrow">КАТАЛОГ</div>
                  <h2>Популярные товары</h2>
                </div>
                <button className="text-button" onClick={() => setPage('shop')}>
                  Все товары →
                </button>
              </div>

              <div className="product-list">
                {loading ? (
                  <p>Загружаем товары...</p>
                ) : products.length === 0 ? (
                  <p>Пока товаров нет.</p>
                ) : (
                  products.slice(0, 2).map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      isFavorite={favoriteIds.includes(String(product.id))}
                      onToggleFavorite={() => toggleFavorite(product)}
                      onClick={() => openProduct(product)}
                    />
                  ))
                )}
              </div>
            </section>
          </>
        )}

        {page === 'shop' && (
          <section className="page-section">
            <div className="eyebrow">POLLAZ / SHOP</div>
            <h1 className="page-title">Магазин</h1>
            <p className="page-description">
              Выбирайте проверенную технику по выгодным ценам.
            </p>

            <div className="category-tabs">
              {['Все', 'Телефоны', 'Планшеты'].map((item) => (
                <button
                  key={item}
                  className={category === item ? 'active' : ''}
                  onClick={() => setCategory(item)}
                >
                  {item}
                </button>
              ))}
            </div>

            <div className="catalog-tools">
              <div className="catalog-search-wrap">
                <span aria-hidden="true">⌕</span>
                <input
                  type="search"
                  value={catalogSearch}
                  onChange={(event) => setCatalogSearch(event.target.value)}
                  placeholder="Поиск по названию, модели..."
                  aria-label="Поиск товаров"
                />
                {catalogSearch && (
                  <button type="button" onClick={() => setCatalogSearch('')} aria-label="Очистить поиск">×</button>
                )}
              </div>
              <select
                className="catalog-sort"
                value={catalogSort}
                onChange={(event) => setCatalogSort(event.target.value)}
                aria-label="Сортировка товаров"
              >
                <option value="newest">Сначала новые</option>
                <option value="price-asc">Сначала дешевле</option>
                <option value="price-desc">Сначала дороже</option>
                <option value="name">По названию</option>
              </select>
            </div>

            <div className="catalog-results-count">
              Найдено товаров: {filteredProducts.length}
            </div>

            <div className="product-list">
              {loading ? (
                <p>Загружаем товары...</p>
              ) : filteredProducts.length === 0 ? (
                <p>{catalogSearch ? 'Ничего не найдено. Попробуйте изменить запрос.' : 'В этой категории пока нет товаров.'}</p>
              ) : (
                filteredProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    isFavorite={favoriteIds.includes(String(product.id))}
                    onToggleFavorite={() => toggleFavorite(product)}
                    onClick={() => openProduct(product)}
                  />
                ))
              )}
            </div>
          </section>
        )}

        {page === 'product' && selectedProduct && (
          <section className="page-section">
            <button className="text-button" onClick={() => setPage('shop')}>
              ← Назад в магазин
            </button>

            <div className="eyebrow">POLLAZ / PRODUCT</div>
            <h1 className="page-title">{selectedProduct.name}</h1>

            <div className="product-gallery">
              <div
                className="product-detail-image"
                onClick={() => {
                  if (selectedProduct.image_urls.length > 0) setIsImageZoomOpen(true)
                }}
                style={{
                  cursor: selectedProduct.image_urls.length > 0 ? 'zoom-in' : 'default',
                  position: 'relative',
                }}
              >
                {selectedProduct.image_urls.length > 0 ? (
                  <img
                    src={selectedProduct.image_urls[Math.min(selectedImageIndex, selectedProduct.image_urls.length - 1)]}
                    alt={`${selectedProduct.name}, фото ${selectedImageIndex + 1}`}
                  />
                ) : (
                  <span>{selectedProduct.emoji}</span>
                )}

                {selectedProduct.image_urls.length > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label="Предыдущее фото"
                      onClick={(event) => {
                        event.stopPropagation()
                        setSelectedImageIndex((current) =>
                          (current - 1 + selectedProduct.image_urls.length) % selectedProduct.image_urls.length
                        )
                      }}
                      style={{
                        position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)',
                        width: 42, height: 42, border: 0, borderRadius: '50%',
                        background: 'rgba(17, 24, 39, 0.72)', color: '#fff',
                        fontSize: 27, lineHeight: 1, cursor: 'pointer', zIndex: 2,
                      }}
                    >
                      ‹
                    </button>
                    <button
                      type="button"
                      aria-label="Следующее фото"
                      onClick={(event) => {
                        event.stopPropagation()
                        setSelectedImageIndex((current) => (current + 1) % selectedProduct.image_urls.length)
                      }}
                      style={{
                        position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)',
                        width: 42, height: 42, border: 0, borderRadius: '50%',
                        background: 'rgba(17, 24, 39, 0.72)', color: '#fff',
                        fontSize: 27, lineHeight: 1, cursor: 'pointer', zIndex: 2,
                      }}
                    >
                      ›
                    </button>
                  </>
                )}
              </div>

              {selectedProduct.image_urls.length > 1 && (
                <div
                  className="product-gallery-thumbnails"
                  style={{ display: 'flex', gap: 10, overflowX: 'auto', padding: '12px 2px 4px' }}
                >
                  {selectedProduct.image_urls.map((url, index) => (
                    <button
                      key={`${url}-${index}`}
                      type="button"
                      onClick={() => setSelectedImageIndex(index)}
                      aria-label={`Показать фото ${index + 1}`}
                      aria-pressed={selectedImageIndex === index}
                      style={{
                        flex: '0 0 68px',
                        width: 68,
                        height: 68,
                        padding: 3,
                        borderRadius: 12,
                        overflow: 'hidden',
                        border: selectedImageIndex === index ? '2px solid #111827' : '1px solid #d1d5db',
                        background: '#fff',
                        cursor: 'pointer',
                      }}
                    >
                      <img
                        src={url}
                        alt={`Миниатюра ${index + 1}`}
                        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {isImageZoomOpen && selectedProduct.image_urls.length > 0 && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Просмотр фотографии товара"
                onClick={() => setIsImageZoomOpen(false)}
                style={{
                  position: 'fixed',
                  inset: 0,
                  zIndex: 9999,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 20,
                  background: 'rgba(0, 0, 0, 0.88)',
                  cursor: 'zoom-out',
                }}
              >
                <button
                  type="button"
                  aria-label="Закрыть просмотр"
                  onClick={() => setIsImageZoomOpen(false)}
                  style={{
                    position: 'absolute',
                    top: 18,
                    right: 18,
                    width: 42,
                    height: 42,
                    border: 0,
                    borderRadius: '50%',
                    background: 'rgba(255,255,255,0.16)',
                    color: '#fff',
                    fontSize: 28,
                    cursor: 'pointer',
                  }}
                >
                  ×
                </button>
                {selectedProduct.image_urls.length > 1 && (
                  <button
                    type="button"
                    aria-label="Предыдущее фото"
                    onClick={(event) => {
                      event.stopPropagation()
                      setSelectedImageIndex((current) =>
                        (current - 1 + selectedProduct.image_urls.length) % selectedProduct.image_urls.length
                      )
                    }}
                    style={{
                      position: 'absolute', left: 18, top: '50%', transform: 'translateY(-50%)',
                      width: 48, height: 48, border: 0, borderRadius: '50%',
                      background: 'rgba(255,255,255,0.2)', color: '#fff',
                      fontSize: 32, cursor: 'pointer',
                    }}
                  >‹</button>
                )}
                <img
                  src={selectedProduct.image_urls[Math.min(selectedImageIndex, selectedProduct.image_urls.length - 1)]}
                  alt={selectedProduct.name}
                  onClick={(event) => event.stopPropagation()}
                  style={{ maxWidth: '100%', maxHeight: '90vh', objectFit: 'contain', borderRadius: 12 }}
                />
                {selectedProduct.image_urls.length > 1 && (
                  <button
                    type="button"
                    aria-label="Следующее фото"
                    onClick={(event) => {
                      event.stopPropagation()
                      setSelectedImageIndex((current) => (current + 1) % selectedProduct.image_urls.length)
                    }}
                    style={{
                      position: 'absolute', right: 18, top: '50%', transform: 'translateY(-50%)',
                      width: 48, height: 48, border: 0, borderRadius: '50%',
                      background: 'rgba(255,255,255,0.2)', color: '#fff',
                      fontSize: 32, cursor: 'pointer',
                    }}
                  >›</button>
                )}
              </div>
            )}

            <div className="product-detail-info">
              <div className="product-detail-heading">
                <span className="product-availability"><span /> В наличии</span>
                <span className="product-detail-code">POLLAZ / ORIGINAL</span>
                <button
                  type="button"
                  className={`favorite-button detail-favorite ${favoriteIds.includes(String(selectedProduct.id)) ? 'is-favorite' : ''}`}
                  aria-label={favoriteIds.includes(String(selectedProduct.id)) ? 'Убрать из избранного' : 'Добавить в избранное'}
                  aria-pressed={favoriteIds.includes(String(selectedProduct.id))}
                  onClick={() => toggleFavorite(selectedProduct)}
                >{favoriteIds.includes(String(selectedProduct.id)) ? '♥' : '♡'}</button>
              </div>

              <h2>{selectedProduct.name}</h2>
              <p className="product-detail-subtitle">Проверенная техника · Готова к покупке</p>

              <div className="product-specifications">
                <div className="product-detail-row">
                  <span>Память</span>
                  <strong>{selectedProduct.memory || 'Не указана'}</strong>
                </div>
                <div className="product-detail-row">
                  <span>Состояние устройства</span>
                  <strong>{selectedProduct.condition || 'Не указано'}</strong>
                </div>
                <div className="product-detail-row">
                  <span>Наличие</span>
                  <strong className="spec-available">В наличии</strong>
                </div>
              </div>

              <div className="product-description-block">
                <h3>О товаре</h3>
                <p>{selectedProduct.description.trim() || 'Подробности о состоянии и комплектации можно уточнить у нашего менеджера. Перед покупкой вы можете задать все интересующие вопросы.'}</p>
              </div>

              <div className="product-purchase-panel">
                <div>
                  <span className="purchase-caption">Стоимость</span>
                  <div className="product-detail-price">{selectedProduct.price}</div>
                </div>
                <div className="purchase-actions">
                  <button
                    className="product-add-button"
                    onClick={() => {
                      addToCart(selectedProduct)
                      alert('Товар добавлен в корзину!')
                    }}
                  >
                    Добавить в корзину
                  </button>
                  <button
                    className="product-buy-button"
                    onClick={() => {
                      addToCart(selectedProduct)
                      setPage('cart')
                      window.scrollTo({ top: 0, behavior: 'smooth' })
                    }}
                  >
                    Купить сейчас →
                  </button>
                </div>
              </div>
            </div>

            {relatedProducts.length > 0 && (
              <section className="related-products">
                <div className="section-heading">
                  <div>
                    <div className="eyebrow">YOU MAY ALSO LIKE</div>
                    <h2>Похожие товары</h2>
                  </div>
                </div>
                <div className="product-list">
                  {relatedProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      isFavorite={favoriteIds.includes(String(product.id))}
                      onToggleFavorite={() => toggleFavorite(product)}
                      onClick={() => openProduct(product)}
                    />
                  ))}
                </div>
              </section>
            )}
          </section>
        )}


        {page === 'cart' && (
          <section className="page-section">
            <div className="eyebrow">POLLAZ / CART</div>
            <h1 className="page-title">Корзина</h1>

            {cart.length === 0 ? (
              <div className="profile-card">
                <h2>Корзина пока пуста</h2>
                <p>Добавьте понравившиеся товары из магазина.</p>
                <button
                  className="submit-button"
                  onClick={() => setPage('shop')}
                >
                  Перейти в магазин →
                </button>
              </div>
            ) : (
              <>
                <div className="product-list">
                  {cart.map((product) => (
                    <div className="product-card" key={product.id}>
                      <div className="product-image">
                        {product.image_url ? (
                          <img
                            src={product.image_url}
                            alt={product.name}
                            style={{
                              width: '100%',
                              height: '100%',
                              objectFit: 'contain'
                            }}
                          />
                        ) : (
                          <span className="product-emoji">{product.emoji}</span>
                        )}
                      </div>

                      <div className="product-info">
                        <div>
                          <h3>{product.name}</h3>
                          <p>{product.memory}</p>
                          <strong>{product.price}</strong>
                        </div>

                        <button
                          className="text-button"
                          onClick={() =>
                            setCart((current) =>
                              current.filter((item) => item.id !== product.id)
                            )
                          }
                        >
                          Удалить
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="form-card">
                  <h2>Оформление заказа</h2>

                  <label>Ваше имя</label>
                  <input
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Введите имя"
                  />

                  <label>Телефон или Telegram</label>
                  <input
                    value={orderContact}
                    onChange={(e) => setOrderContact(e.target.value)}
                    placeholder="+7 999 123-45-67"
                  />

                  <label>Способ получения</label>
                  <select
                    value={deliveryMethod}
                    onChange={(e) => setDeliveryMethod(e.target.value)}
                  >
                    <option value="Самовывоз">Самовывоз</option>
                    <option value="Доставка">Доставка</option>
                  </select>

                  {deliveryMethod === 'Доставка' && (
                    <>
                      <label>Адрес доставки</label>
                      <input
                        value={deliveryAddress}
                        onChange={(e) => setDeliveryAddress(e.target.value)}
                        placeholder="Введите адрес"
                      />
                    </>
                  )}

                  <label>Комментарий к заказу</label>
                  <textarea
                    value={orderComment}
                    onChange={(e) => setOrderComment(e.target.value)}
                    placeholder="Дополнительная информация"
                  />

                  <div className="form-info">
                    Итоговая стоимость будет рассчитана по актуальным ценам магазина.
                  </div>

                  <button
                    className="submit-button"
                    disabled={isSubmittingOrder}
                    onClick={submitOrder}
                  >
                    {isSubmittingOrder ? 'Оформляем...' : 'Подтвердить заказ →'}
                  </button>
                </div>
              </>
            )}
          </section>
        )}


        {page === 'buy' && (
          <section className="page-section">
            <div className="eyebrow">POLLAZ / BUYBACK</div>
            <h1 className="page-title">Продайте свою технику</h1>
            <p className="page-description">
              Оставьте заявку, и наш менеджер свяжется с вами для оценки устройства.
            </p>

            <div className="form-card">
              <label>Что хотите продать?</label>
              <div className="choice-grid">
                <button
                  className={`choice ${buyCategory === 'Телефон' ? 'active' : ''}`}
                  onClick={() => setBuyCategory('Телефон')}
                >
                  📱 Телефон
                </button>
                <button
                  className={`choice ${buyCategory === 'Планшет' ? 'active' : ''}`}
                  onClick={() => setBuyCategory('Планшет')}
                >
                  📲 Планшет
                </button>
              </div>

              <label>Модель устройства</label>
              <input
                value={model}
                onChange={(event) => setModel(event.target.value)}
                placeholder="Например, iPhone 15 Pro"
              />

              <label>Ваш контакт</label>
              <input
                value={contact}
                onChange={(event) => setContact(event.target.value)}
                placeholder="Telegram или номер телефона"
              />

              <div className="form-info">
                После отправки заявки менеджер уточнит состояние и предложит цену.
              </div>

              <button
                className="submit-button"
                onClick={() => alert('Отправку заявок подключим следующим этапом.')}
              >
                Отправить заявку →
              </button>
            </div>
          </section>
        )}

        {page === 'profile' && (
          <section className="page-section">
            <div className="eyebrow">POLLAZ / ACCOUNT</div>
            <h1 className="page-title">Профиль</h1>

            <div className="profile-card">
              <div className="profile-avatar">P</div>
              <h2>
                {telegramAuthLoading
                  ? 'Загрузка аккаунта...'
                  : telegramUser?.first_name || 'Мой аккаунт'}
              </h2>
              <p>
                {telegramUser
                  ? (telegramUser.username ? `@${telegramUser.username}` : 'Telegram подключён')
                  : telegramAuthError || 'Telegram не подключён'}
              </p>
            </div>

            <div className="profile-menu">
              <div>Мои заявки <span>→</span></div>
              <div>Мои заказы <span>↓</span></div>
              <div>Поддержка <span>→</span></div>
            </div>

            <section className="favorites-section">
              <div className="section-heading">
                <div>
                  <div className="eyebrow">ORDER HISTORY</div>
                  <h2>Мои заказы <span className="favorites-count">{customerOrders.length}</span></h2>
                </div>
              </div>

              {telegramAuthLoading ? (
                <div className="profile-card">Подключаем Telegram...</div>
              ) : !telegramUser ? (
                <div className="profile-card">
                  <h3>Telegram не подключён</h3>
                  <p>{telegramAuthError || 'Откройте приложение через Telegram, чтобы увидеть свои заказы.'}</p>
                </div>
              ) : customerOrdersLoading ? (
                <div className="profile-card">Загружаем ваши заказы...</div>
              ) : customerOrdersError ? (
                <div className="admin-orders-error">{customerOrdersError}</div>
              ) : customerOrders.length === 0 ? (
                <div className="profile-card">
                  <h3>Заказов пока нет</h3>
                  <p>Оформленные вами заказы появятся здесь.</p>
                  <button className="submit-button" onClick={() => setPage('shop')}>
                    Перейти в магазин →
                  </button>
                </div>
              ) : (
                <div className="admin-orders-list">
                  {customerOrders.map((order: any) => (
                    <article className="admin-order-card" key={order.id}>
                      <div className="admin-order-top">
                        <div>
                          <span className="admin-order-number">МОЙ ЗАКАЗ</span>
                          <h2>#{String(order.id).slice(0, 8)}</h2>
                        </div>
                        <strong className="admin-order-total">
                          {Number(order.total || 0).toLocaleString('ru-RU')} ₽
                        </strong>
                      </div>

                      <div className="admin-order-customer">
                        <p>
                          <span>Статус:</span>{' '}
                          {({
                            new: 'Новый',
                            confirmed: 'Подтверждён',
                            processing: 'В обработке',
                            completed: 'Выполнен',
                            cancelled: 'Отменён',
                          } as Record<string, string>)[order.status] || order.status || 'Не указан'}
                        </p>
                        <p><span>Получение:</span> {order.delivery_method || 'Не указано'}</p>
                        {order.created_at && (
                          <p><span>Дата:</span> {new Date(order.created_at).toLocaleString('ru-RU')}</p>
                        )}
                      </div>

                      <div className="admin-order-items">
                        <strong>Товары</strong>
                        {!Array.isArray(order.items) || order.items.length === 0 ? (
                          <p>Состав заказа не найден.</p>
                        ) : (
                          order.items.map((item: any, index: number) => (
                            <div className="admin-order-item" key={item.id || `${order.id}-${index}`}>
                              <span>{item.product_name || 'Товар'} × {item.quantity || 1}</span>
                              <strong>
                                {(Number(item.price || 0) * Number(item.quantity || 1)).toLocaleString('ru-RU')} ₽
                              </strong>
                            </div>
                          ))
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="favorites-section">
              <div className="section-heading">
                <div>
                  <div className="eyebrow">SAVED ITEMS</div>
                  <h2>Избранное <span className="favorites-count">{favoriteProducts.length}</span></h2>
                </div>
                {favoriteProducts.length > 0 && (
                  <button className="text-button" onClick={() => setFavoriteIds([])}>Очистить</button>
                )}
              </div>
              {favoriteProducts.length === 0 ? (
                <div className="profile-card favorites-empty">
                  <div className="favorites-empty-icon">♡</div>
                  <h3>Пока ничего нет</h3>
                  <p>Нажимайте на сердечко у понравившихся товаров — они появятся здесь.</p>
                  <button className="submit-button" onClick={() => setPage('shop')}>Перейти в магазин →</button>
                </div>
              ) : (
                <div className="product-list">
                  {favoriteProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      isFavorite={true}
                      onToggleFavorite={() => toggleFavorite(product)}
                      onClick={() => openProduct(product)}
                    />
                  ))}
                </div>
              )}
            </section>
          </section>
        )}

        {page === 'admin' && isAdmin && (
          <section className="page-section admin-dashboard">
            <div className="admin-dashboard-heading">
              <div>
                <div className="eyebrow">POLLAZ / CONTROL</div>
                <h1 className="page-title">{adminTab === 'orders' ? 'Заказы' : 'Товары'}</h1>
                <p className="page-description">
                  {adminTab === 'orders' ? 'Управление заказами покупателей.' : 'Добавление и управление товарами каталога.'}
                </p>
              </div>

              <div className="admin-dashboard-actions">
                <button className="admin-refresh" onClick={adminTab === 'orders' ? loadOrders : loadAdminProducts} disabled={adminTab === 'orders' ? ordersLoading : adminProductsLoading}>
                  {(adminTab === 'orders' ? ordersLoading : adminProductsLoading) ? 'Загрузка...' : 'Обновить'}
                </button>
                <button className="admin-logout" onClick={adminLogout}>
                  Выйти
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, margin: '18px 0', flexWrap: 'wrap' }}>
              <button className={adminTab === 'orders' ? 'submit-button' : 'admin-refresh'} onClick={() => setAdminTab('orders')}>Заказы</button>
              <button className={adminTab === 'products' ? 'submit-button' : 'admin-refresh'} onClick={() => setAdminTab('products')}>Товары</button>
            </div>

            {adminTab === 'products' ? (
              <div>
                <div className="form-card" style={{ marginBottom: 20 }}>
                  <h2>{editingProductId ? 'Редактировать товар' : 'Добавить товар'}</h2>
                  <label>Бренд *</label>
                  <input value={productBrand} onChange={(e) => setProductBrand(e.target.value)} placeholder="Apple" />
                  <label>Модель *</label>
                  <input value={productModel} onChange={(e) => setProductModel(e.target.value)} placeholder="iPhone 17 Pro Max" />
                  <label>Память</label>
                  <input value={productStorage} onChange={(e) => setProductStorage(e.target.value)} placeholder="256 GB" />
                  <label>Состояние *</label>
                  <input value={productCondition} onChange={(e) => setProductCondition(e.target.value)} placeholder="Отличное" />
                  <label>Описание</label>
                  <textarea value={productDescription} onChange={(e) => setProductDescription(e.target.value)} placeholder="Описание товара" />
                  <label>Цена, ₽ *</label>
                  <input type="number" min="0" value={productPrice} onChange={(e) => setProductPrice(e.target.value)} placeholder="95000" />
                  <label>Фотографии товара</label>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => {
                      const selectedFiles = Array.from(e.target.files || [])
                      setProductFiles((current) => [...current, ...selectedFiles])
                      e.currentTarget.value = ''
                    }}
                  />
                  <p style={{ fontSize: 13, opacity: 0.7, margin: '6px 0 10px' }}>
                    Можно выбрать несколько изображений. Они загрузятся в Supabase Storage при сохранении товара.
                  </p>
                  {productPreviewUrls.length > 0 && (
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', margin: '10px 0' }}>
                      {productPreviewUrls.map((url, index) => (
                        <div key={`${url}-${index}`} style={{ position: 'relative', width: 92 }}>
                          <img
                            src={url}
                            alt={`Предпросмотр ${index + 1}`}
                            style={{ width: 92, height: 92, objectFit: 'cover', borderRadius: 8 }}
                          />
                          <button
                            type="button"
                            className="admin-refresh"
                            style={{ width: '100%', marginTop: 4, padding: '5px 4px' }}
                            onClick={() => setProductFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))}
                          >
                            Убрать
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <label>Дополнительные ссылки на фотографии (необязательно)</label>
                  <textarea
                    value={productImageUrls}
                    onChange={(e) => setProductImageUrls(e.target.value)}
                    placeholder={'https://.../photo1.jpg\nhttps://.../photo2.jpg'}
                  />
                  <label>Статус</label>
                  <select value={productStatus} onChange={(e) => setProductStatus(e.target.value)}>
                    <option value="draft">Черновик</option>
                    <option value="available">Опубликован / в наличии</option>
                    <option value="unavailable">Скрыт / нет в наличии</option>
                  </select>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '12px 0' }}>
                    <input type="checkbox" checked={productFeatured} onChange={(e) => setProductFeatured(e.target.checked)} />
                    Рекомендуемый товар
                  </label>
                  <button className="submit-button" onClick={saveProduct} disabled={savingProduct}>
                    {savingProduct ? 'Сохраняем...' : editingProductId ? 'Сохранить изменения' : 'Добавить товар'}
                  </button>
                  {editingProductId && <button className="admin-refresh" style={{ marginLeft: 8 }} onClick={resetProductForm}>Отмена</button>}
                </div>

                <div className="admin-orders-count">Всего товаров: <strong>{adminProducts.length}</strong></div>
                {adminProductsError && <div className="admin-orders-error">{adminProductsError}</div>}
                {adminProductsLoading ? (
                  <div className="profile-card">Загружаем товары...</div>
                ) : adminProducts.length === 0 ? (
                  <div className="profile-card"><h2>Товаров пока нет</h2></div>
                ) : (
                  <div className="admin-orders-list">
                    {adminProducts.map((product) => (
                      <article className="admin-order-card" key={product.id}>
                        <div className="admin-order-top">
                          <div>
                            <span className="admin-order-number">{product.status === 'available' ? 'ОПУБЛИКОВАН' : product.status === 'draft' ? 'ЧЕРНОВИК' : 'СКРЫТ'}</span>
                            <h2>{product.name || `${product.brand} ${product.model}`}</h2>
                            <p>{product.storage || 'Память не указана'} · {product.condition}</p>
                          </div>
                          <strong className="admin-order-total">{product.price.toLocaleString('ru-RU')} ₽</strong>
                        </div>
                        {product.image_urls.length > 0 && <p style={{ overflowWrap: 'anywhere' }}>Фотографий: {product.image_urls.length}</p>}
                        {product.is_featured && <p>★ Рекомендуемый товар</p>}
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                          <button className="admin-refresh" onClick={() => startEditProduct(product)}>Изменить</button>
                          {product.status === 'available' ? (
                            <button className="admin-refresh" onClick={() => changeProductStatus(product, 'unavailable')}>Скрыть</button>
                          ) : (
                            <button className="admin-refresh" onClick={() => changeProductStatus(product, 'available')}>Опубликовать</button>
                          )}
                          {product.status !== 'draft' && <button className="admin-refresh" onClick={() => changeProductStatus(product, 'draft')}>В черновик</button>}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            ) : (
            <>
            <div className="admin-orders-count">
              Всего заказов: <strong>{orders.length}</strong>
            </div>

            {ordersError && (
              <div className="admin-orders-error">{ordersError}</div>
            )}

            {ordersLoading ? (
              <div className="profile-card">Загружаем заказы...</div>
            ) : orders.length === 0 ? (
              <div className="profile-card">
                <h2>Пока заказов нет</h2>
                <p>Новые заказы покупателей появятся здесь.</p>
              </div>
            ) : (
              <div className="admin-orders-list">
                {orders.map((order: any) => (
                  <article className="admin-order-card" key={order.id}>
                    <div className="admin-order-top">
                      <div>
                        <span className="admin-order-number">ЗАКАЗ</span>
                        <h2>#{String(order.id).slice(0, 8)}</h2>
                      </div>
                      <strong className="admin-order-total">
                        {Number(order.total || 0).toLocaleString('ru-RU')} ₽
                      </strong>
                    </div>

                    <div className="admin-order-customer">
                      <p><span>Покупатель:</span> {order.customer_name || 'Не указано'}</p>
                      <p><span>Контакт:</span> {order.contact || 'Не указан'}</p>
                      <p><span>Получение:</span> {order.delivery_method || 'Не указано'}</p>
                      {order.delivery_address && (
                        <p><span>Адрес:</span> {order.delivery_address}</p>
                      )}
                      {order.comment && (
                        <p><span>Комментарий:</span> {order.comment}</p>
                      )}
                      {order.created_at && (
                        <p><span>Дата:</span> {new Date(order.created_at).toLocaleString('ru-RU')}</p>
                      )}
                    </div>

                    <div className="admin-order-items">
                      <strong>Товары</strong>
                      {order.items.length === 0 ? (
                        <p>Состав заказа не найден.</p>
                      ) : (
                        order.items.map((item: any, index: number) => (
                          <div className="admin-order-item" key={item.id || `${order.id}-${index}`}>
                            <span>{item.product_name || 'Товар'} × {item.quantity || 1}</span>
                            <strong>
                              {(Number(item.price || 0) * Number(item.quantity || 1)).toLocaleString('ru-RU')} ₽
                            </strong>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="admin-order-status">
                      <label htmlFor={`order-status-${order.id}`}>Статус заказа</label>
                      <select
                        id={`order-status-${order.id}`}
                        value={order.status || 'new'}
                        disabled={updatingOrderId === order.id}
                        onChange={(event) => updateOrderStatus(order.id, event.target.value)}
                      >
                        <option value="new">Новый</option>
                        <option value="confirmed">Подтверждён</option>
                        <option value="processing">В обработке</option>
                        <option value="completed">Выполнен</option>
                        <option value="cancelled">Отменён</option>
                      </select>
                      {updatingOrderId === order.id && (
                        <small>Сохраняем статус...</small>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
            </>
            )}
          </section>
        )}

      </main>

      {page !== 'admin' && (
      <nav className="bottom-nav">
        <NavButton active={page === 'home'} icon="⌂" label="Главная" onClick={() => setPage('home')} />
        <NavButton active={page === 'buy'} icon="↗" label="Скупка" onClick={() => setPage('buy')} />
        <NavButton active={page === 'shop' || page === 'product'} icon="▣" label="Магазин" onClick={() => setPage('shop')} />
        <NavButton
          active={page === 'cart'}
          icon="🛒"
          label={`Корзина ${cart.length}`}
          onClick={() => setPage('cart')}
        />
        <NavButton active={page === 'profile'} icon="○" label="Профиль" onClick={() => setPage('profile')} />
      </nav>
      )}
    </div>
  )
}

function ProductCard({
  product,
  isFavorite,
  onToggleFavorite,
  onClick,
}: {
  product: Product
  isFavorite: boolean
  onToggleFavorite: () => void
  onClick: () => void
}) {
  return (
    <article
      className="product-card"
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onClick()
        }
      }}
    >
      <div className="product-image" style={{ position: 'relative' }}>
        <span className="product-tag">{product.tag}</span>
        <button
          type="button"
          className={`favorite-button ${isFavorite ? 'is-favorite' : ''}`}
          aria-label={isFavorite ? 'Убрать из избранного' : 'Добавить в избранное'}
          aria-pressed={isFavorite}
          onClick={(event) => {
            event.stopPropagation()
            onToggleFavorite()
          }}
          onKeyDown={(event) => event.stopPropagation()}
        >{isFavorite ? '♥' : '♡'}</button>

        {product.image_url ? (
          <img
            src={product.image_url}
            alt={product.name}
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
          />
        ) : (
          <span className="product-emoji">{product.emoji}</span>
        )}
      </div>

      <div className="product-info">
        <div>
          <h3>{product.name}</h3>
          <p>{product.memory} · {product.condition}</p>
        </div>
        <strong>{product.price}</strong>
      </div>
    </article>
  )
}

function NavButton({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean
  icon: string
  label: string
  onClick: () => void
}) {
  return (
    <button className={`nav-item ${active ? 'nav-active' : ''}`} onClick={onClick}>
      <span className="nav-icon">{icon}</span>
      <span>{label}</span>
    </button>
  )
}

export default App
