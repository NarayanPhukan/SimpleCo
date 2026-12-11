package com.babyygurll.store.data.model

import com.babyygurll.store.util.ImageUrlUtils
import com.google.gson.annotations.SerializedName

data class ProductColor(
    @SerializedName("name") val name: String = "",
    @SerializedName("hex") val hex: String = ""
)

data class ProductVariant(
    @SerializedName("id") val id: String = "",
    @SerializedName("name") val name: String = "",
    @SerializedName("size") val size: String? = null,
    @SerializedName("color") val color: String? = null,
    @SerializedName("colorHex") val colorHex: String? = null,
    @SerializedName("price") val price: Double = 0.0,
    @SerializedName("originalPrice") val originalPrice: Double? = null,
    @SerializedName("stock") val stock: Int = 5,
    @SerializedName("sku") val sku: String? = null,
    @SerializedName("image") val image: String? = null
)

data class Product(
    @SerializedName("_id") val mongoId: String? = null,
    @SerializedName("id") val id: String = "",
    @SerializedName("sku") val sku: String? = null,
    @SerializedName("name") val name: String = "",
    @SerializedName("category") val category: String = "plushies",
    @SerializedName("categoryName") val categoryName: String = "Amigurumi Plushies",
    @SerializedName("subcategory") val subcategory: String? = null,
    @SerializedName("subcategoryName") val subcategoryName: String? = null,
    @SerializedName("price") val price: Double = 0.0,
    @SerializedName("originalPrice") val originalPrice: Double? = null,
    @SerializedName("image") val image: String = "",
    @SerializedName("images") val images: List<String> = emptyList(),
    @SerializedName("badge") val badge: String? = null,
    @SerializedName("rating") val rating: Double = 5.0,
    @SerializedName("reviewsCount") val reviewsCount: Int = 0,
    @SerializedName("leadTime") val leadTime: String? = "Ready to ship (1-2 days)",
    @SerializedName("description") val description: String = "",
    @SerializedName("colors") val colors: List<ProductColor> = emptyList(),
    @SerializedName("sizes") val sizes: List<String> = emptyList(),
    @SerializedName("variants") val variants: List<ProductVariant> = emptyList(),
    @SerializedName("tags") val tags: List<String> = emptyList(),
    @SerializedName("inStock") val inStock: Boolean = true
) {
    val effectiveId: String
        get() = id.ifBlank { mongoId ?: "" }

    val resolvedPrimaryImage: String
        get() {
            val candidate = if (image.startsWith("/assets/images/") && images.any { !it.startsWith("/assets/images/") }) {
                images.firstOrNull { !it.startsWith("/assets/images/") } ?: image
            } else {
                image.ifBlank { images.firstOrNull() ?: "" }
            }
            return ImageUrlUtils.resolveImageUrl(candidate)
        }

    val allImages: List<String>
        get() {
            val list = if (images.isNotEmpty()) {
                val real = images.filter { !it.startsWith("/assets/images/") }
                if (real.isNotEmpty()) real else images
            } else if (image.isNotBlank()) {
                listOf(image)
            } else emptyList()
            return list.map { ImageUrlUtils.resolveImageUrl(it) }
        }

    val effectiveVariants: List<ProductVariant>
        get() {
            if (variants.isNotEmpty()) return variants
            if (colors.isNotEmpty()) {
                return colors.mapIndexed { idx, c ->
                    ProductVariant(
                        id = "col-$idx",
                        name = c.name,
                        color = c.name,
                        colorHex = c.hex,
                        price = price,
                        originalPrice = originalPrice,
                        stock = if (inStock) 5 else 0
                    )
                }
            }
            return listOf(
                ProductVariant(
                    id = "std-1",
                    name = "Standard Edition",
                    price = price,
                    originalPrice = originalPrice,
                    stock = if (inStock) 5 else 0
                )
            )
        }

    fun matchesCategory(catId: String): Boolean {
        if (catId.isBlank() || catId.equals("all", ignoreCase = true)) return true
        val c = category.lowercase().trim()
        val cName = categoryName.lowercase().trim()
        val target = catId.lowercase().trim()

        if (c == target) return true

        return when (target) {
            "hair-accessories" -> c.contains("hair") || c.contains("scrunchie") || c.contains("accessories") || cName.contains("hair") || cName.contains("scrunchie") || cName.contains("accessories")
            "bags-purses" -> c.contains("bag") || c.contains("purse") || c.contains("tote") || cName.contains("bag") || cName.contains("tote")
            "flowers-bouquets" -> c.contains("flower") || c.contains("floral") || c.contains("bouquet") || cName.contains("flower") || cName.contains("floral") || cName.contains("bouquet")
            "amigurumi-plushies" -> c.contains("plush") || c.contains("amigurumi") || cName.contains("plush") || cName.contains("amigurumi")
            "clothing-wearables" -> c.contains("wearable") || c.contains("apparel") || c.contains("scarf") || c.contains("clothing") || cName.contains("wearable") || cName.contains("scarf")
            "home-living" -> c.contains("home") || c.contains("living") || c.contains("decor") || cName.contains("home") || cName.contains("living")
            "jewellery-keychains" -> c.contains("jewel") || c.contains("keychain") || cName.contains("jewel") || cName.contains("keychain")
            "gifts-special" -> c.contains("gift") || c.contains("special") || c.contains("custom") || cName.contains("gift") || cName.contains("custom")
            else -> c.contains(target) || cName.contains(target)
        }
    }

    fun matchesSubcategory(subcatId: String): Boolean {
        if (subcatId.isBlank() || subcatId.equals("all", ignoreCase = true)) return true
        val s = (subcategory ?: "").lowercase().trim()
        val sn = (subcategoryName ?: "").lowercase().trim()
        val n = name.lowercase().trim()
        val target = subcatId.lowercase().trim()
        val cleanedTarget = target.replace("-", " ")

        if (s == target || s == cleanedTarget || sn == target || sn == cleanedTarget) return true
        if (s.isNotBlank() && (target.contains(s) || s.contains(target))) return true
        if (sn.isNotBlank() && (cleanedTarget.contains(sn) || sn.contains(cleanedTarget))) return true

        // Tokenize target into constituent noun groups (stripping "crochet" and common connectors)
        val words = cleanedTarget.split(" ").filter { it.isNotBlank() && it != "crochet" && it != "and" && it != "&" }
        if (words.isEmpty()) return true

        fun getStems(w: String): List<String> {
            val list = mutableListOf(w)
            if (w.endsWith("ies") && w.length > 3) {
                list.add(w.dropLast(3) + "y")
                list.add(w.dropLast(3) + "ie")
            }
            if (w.endsWith("es") && w.length > 3) {
                list.add(w.dropLast(2))
            }
            if (w.endsWith("s") && w.length > 2) {
                list.add(w.dropLast(1))
            }
            if (w == "scarves") {
                list.add("scarf")
            }
            return list
        }

        // For compound subcategories (e.g. "scarves-shawls", "hair-clips-ties", "beanies-hats"):
        // A product matching ANY constituent word group (e.g. "scarf" or "shawl", "clip" or "tie") is a match!
        val anyWordMatches = words.any { w ->
            val stems = getStems(w)
            stems.any { stem ->
                n.contains(stem) || sn.contains(stem) || s.contains(stem)
            }
        }
        if (anyWordMatches) return true

        return s.contains(target) || sn.contains(cleanedTarget) || n.contains(cleanedTarget)
    }
}

data class AppVersionInfo(
    @SerializedName("latestVersionCode") val latestVersionCode: Int = 3,
    @SerializedName("latestVersionName") val latestVersionName: String = "1.0.2",
    @SerializedName("minRequiredVersionCode") val minRequiredVersionCode: Int = 1,
    @SerializedName("releaseNotes") val releaseNotes: String = "• Fixed account registration and login authentication\n• Fixed product images loading across boutique\n• Live Shiprocket tracking and Razorpay secure checkout",
    @SerializedName("downloadUrl") val downloadUrl: String = "https://raw.githubusercontent.com/NarayanPhukan/SimpleCo/main/android-customer/babyygurll-boutique.apk",
    @SerializedName("critical") val critical: Boolean = false
)

data class StoreSetting(
    @SerializedName("storeName") val storeName: String = "BabyyGurll Crochet Studio",
    @SerializedName("tagline") val tagline: String = "Bespoke Handmade Crochet Creations",
    @SerializedName("announcementText") val announcementText: String = "Free delivery across India on all orders • 100% milk cotton yarn",
    @SerializedName("announcementBadge") val announcementBadge: String = "Code: BABYYGURLL for 15% OFF",
    @SerializedName("announcementActive") val announcementActive: Boolean = true,
    @SerializedName("freeShippingThreshold") val freeShippingThreshold: Double = 0.0,
    @SerializedName("standardShippingFee") val standardShippingFee: Double = 0.0,
    @SerializedName("expressShippingFee") val expressShippingFee: Double = 0.0,
    @SerializedName("supportEmail") val supportEmail: String = "hello@babyygurll.in",
    @SerializedName("supportPhone") val supportPhone: String = "+91 98200 12345",
    @SerializedName("customerAppVersion") val customerAppVersion: AppVersionInfo? = null,
    @SerializedName("appVersion") val appVersion: AppVersionInfo? = null
)

data class Coupon(
    @SerializedName("_id") val id: String? = null,
    @SerializedName("code") val code: String = "",
    @SerializedName("description") val description: String? = null,
    @SerializedName("discountPercent") val discountPercent: Double? = null,
    @SerializedName("discountFlat") val discountFlat: Double? = null,
    @SerializedName("minOrderValue") val minOrderValue: Double? = null,
    @SerializedName("freeShipping") val freeShipping: Boolean = false,
    @SerializedName("active") val active: Boolean = true
)

data class CartItem(
    val product: Product,
    val quantity: Int = 1,
    val customNote: String = "",
    val selectedVariant: ProductVariant? = null,
    val selectedColor: String? = null
) {
    val unitPrice: Double
        get() = selectedVariant?.price ?: product.price

    val cartKey: String
        get() = "${product.effectiveId}_${selectedVariant?.id ?: selectedVariant?.name ?: selectedColor ?: "default"}"
}

data class ShippingAddress(
    @SerializedName("recipientName") val recipientName: String = "",
    @SerializedName("phone") val phone: String = "",
    @SerializedName("street") val street: String = "",
    @SerializedName("city") val city: String = "",
    @SerializedName("state") val state: String = "Maharashtra",
    @SerializedName("zip") val zip: String = "",
    @SerializedName("country") val country: String = "India"
) {
    val name: String get() = recipientName
    val addressLine: String get() = street
    val pincode: String get() = zip

    companion object {
        fun from(
            name: String = "",
            phone: String = "",
            addressLine: String = "",
            city: String = "",
            state: String = "Maharashtra",
            pincode: String = "",
            country: String = "India"
        ) = ShippingAddress(
            recipientName = name,
            phone = phone,
            street = addressLine,
            city = city,
            state = state,
            zip = pincode,
            country = country
        )
    }
}

data class OrderTotals(
    @SerializedName("subtotal") val subtotal: Double = 0.0,
    @SerializedName("shipping") val shipping: Double = 0.0,
    @SerializedName("discount") val discount: Double = 0.0,
    @SerializedName("total") val total: Double = 0.0
)

data class OrderItem(
    @SerializedName("id") val id: String = "",
    @SerializedName("name") val name: String = "",
    @SerializedName("color") val color: String = "Default",
    @SerializedName("price") val price: Double = 0.0,
    @SerializedName("quantity") val quantity: Int = 1,
    @SerializedName("image") val image: String = "",
    @SerializedName("customNote") val customNote: String = ""
) {
    val resolvedImage: String
        get() = ImageUrlUtils.resolveImageUrl(image)
}

data class TimelineEvent(
    @SerializedName("title") val title: String = "",
    @SerializedName("detail") val detail: String = "",
    @SerializedName("time") val time: String = "",
    @SerializedName("completed") val completed: Boolean = false
)

data class Order(
    @SerializedName("orderId") val orderId: String = "",
    @SerializedName("userEmail") val userEmail: String = "",
    @SerializedName("createdAt") val createdAt: String? = null,
    @SerializedName("dateFormatted") val dateFormatted: String = "",
    @SerializedName("statusStage") val statusStage: Int = 0,
    @SerializedName("statusLabel") val statusLabel: String = "Order Placed & Yarn Selected",
    @SerializedName("statusCode") val statusCode: String = "received",
    @SerializedName("carrier") val carrier: String = "Express Delivery",
    @SerializedName("trackingNumber") val trackingNumber: String = "",
    @SerializedName("estimatedDelivery") val estimatedDelivery: String = "",
    @SerializedName("shippingAddress") val shippingAddress: ShippingAddress? = null,
    @SerializedName("paymentMethod") val paymentMethod: String = "Razorpay Online",
    @SerializedName("paymentStatus") val paymentStatus: String = "paid",
    @SerializedName("subtotal") val subtotal: Double = 0.0,
    @SerializedName("discount") val discount: Double = 0.0,
    @SerializedName("shippingCost") val shippingCost: Double = 0.0,
    @SerializedName("total") val total: Double = 0.0,
    @SerializedName("items") val items: List<OrderItem> = emptyList(),
    @SerializedName("timeline") val timeline: List<TimelineEvent> = emptyList(),
    @SerializedName("shiprocketOrderId") val shiprocketOrderId: String? = null,
    @SerializedName("shiprocketShipmentId") val shiprocketShipmentId: String? = null,
    @SerializedName("shiprocketStatus") val shiprocketStatus: String? = null,
    @SerializedName("cancelReason") val cancelReason: String? = null,
    @SerializedName("cancelledAt") val cancelledAt: String? = null,
    @SerializedName("razorpayRefundId") val razorpayRefundId: String? = null,
    @SerializedName("refundStatus") val refundStatus: String? = null,
    @SerializedName("refundAmount") val refundAmount: Double? = null
) {
    val id: String
        get() = orderId

    val displayDate: String
        get() {
            if (!createdAt.isNullOrBlank()) {
                try {
                    val sdfUtc = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", java.util.Locale.US).apply {
                        timeZone = java.util.TimeZone.getTimeZone("UTC")
                    }
                    val cleanCreated = createdAt.substringBefore(".")
                    val parsed = sdfUtc.parse(cleanCreated)
                    if (parsed != null) {
                        val sdfOut = java.text.SimpleDateFormat("d MMM yyyy", java.util.Locale.ENGLISH)
                        return sdfOut.format(parsed)
                    }
                } catch (_: Exception) {}
            }
            return dateFormatted.ifBlank { "Recent" }
        }

    val status: String
        get() = statusCode.ifBlank { statusLabel }

    val isCancelled: Boolean
        get() = statusCode.equals("cancelled", ignoreCase = true)

    val canCancel: Boolean
        get() = !isCancelled && !statusCode.equals("delivered", ignoreCase = true)
}

data class OrderCreateRequest(
    @SerializedName("userEmail") val userEmail: String,
    @SerializedName("shippingAddress") val shippingAddress: ShippingAddress,
    @SerializedName("paymentMethod") val paymentMethod: String,
    @SerializedName("paymentStatus") val paymentStatus: String,
    @SerializedName("razorpayPaymentId") val razorpayPaymentId: String = "",
    @SerializedName("razorpayOrderId") val razorpayOrderId: String = "",
    @SerializedName("totals") val totals: OrderTotals,
    @SerializedName("items") val items: List<OrderItem>
)

data class User(
    @SerializedName("_id") val mongoId: String? = null,
    @SerializedName("id") val id: String? = null,
    @SerializedName("name") val name: String = "",
    @SerializedName("email") val email: String = "",
    @SerializedName("phone") val phone: String? = null,
    @SerializedName("memberTier") val memberTier: String? = "VIP Collector Club",
    @SerializedName("memberSince") val memberSince: String? = null
) {
    val effectiveId: String
        get() = id ?: mongoId ?: email
}

data class AuthResponse(
    @SerializedName("success") val success: Boolean = false,
    @SerializedName("token") val token: String? = null,
    @SerializedName("user") val user: User? = null,
    @SerializedName("data") val data: User? = null,
    @SerializedName("message") val message: String? = null
) {
    val effectiveUser: User?
        get() = user ?: data
}

data class ApiResponse<T>(
    @SerializedName("success") val success: Boolean = false,
    @SerializedName("data") val data: T? = null,
    @SerializedName("message") val message: String? = null,
    @SerializedName("count") val count: Int? = null
)

// Customer Notifications
data class StoreNotification(
    @SerializedName("_id") val id: String = "",
    @SerializedName("recipient") val recipient: String = "all",
    @SerializedName("role") val role: String = "customer",
    @SerializedName("title") val title: String = "",
    @SerializedName("message") val message: String = "",
    @SerializedName("type") val type: String = "general", // order, shipping, promotion, system, general
    @SerializedName("data") val data: Map<String, Any?> = emptyMap(),
    @SerializedName("isRead") val isRead: Boolean = false,
    @SerializedName("createdAt") val createdAt: String? = null
) {
    val orderId: String?
        get() = (data["orderId"] as? String) ?: (data["orderNumber"] as? String)

    val relativeTime: String
        get() {
            if (createdAt.isNullOrBlank()) return "Recent"
            return try {
                val clean = createdAt.replace("Z", "+00:00")
                val parsed = java.time.Instant.parse(if (clean.contains("+") || clean.endsWith("Z")) clean else "${clean}Z")
                val now = java.time.Instant.now()
                val diffSeconds = java.time.Duration.between(parsed, now).seconds
                when {
                    diffSeconds < 60 -> "Just now"
                    diffSeconds < 3600 -> "${diffSeconds / 60}m ago"
                    diffSeconds < 86400 -> "${diffSeconds / 3600}h ago"
                    diffSeconds < 172800 -> "Yesterday"
                    else -> "${diffSeconds / 86400}d ago"
                }
            } catch (e: Exception) {
                "Recent"
            }
        }
}

data class CustomerNotificationsResponse(
    @SerializedName("success") val success: Boolean = true,
    @SerializedName("count") val count: Int = 0,
    @SerializedName("unreadCount") val unreadCount: Int = 0,
    @SerializedName("data") val data: List<StoreNotification> = emptyList()
)

data class ProductReview(
    @SerializedName("id") val id: String = "",
    @SerializedName("_id") val mongoId: String? = null,
    @SerializedName("productId") val productId: String = "",
    @SerializedName("productName") val productName: String = "",
    @SerializedName("name") val name: String = "",
    @SerializedName("city") val city: String = "India",
    @SerializedName("rating") val rating: Int = 5,
    @SerializedName("quote") val quote: String = "",
    @SerializedName("initials") val initials: String = "BG",
    @SerializedName("verified") val verified: Boolean = false,
    @SerializedName("createdAt") val createdAt: String? = null
)

data class CreateReviewRequest(
    @SerializedName("productId") val productId: String,
    @SerializedName("productName") val productName: String,
    @SerializedName("name") val name: String,
    @SerializedName("city") val city: String,
    @SerializedName("email") val email: String = "",
    @SerializedName("rating") val rating: Int,
    @SerializedName("quote") val quote: String
)


