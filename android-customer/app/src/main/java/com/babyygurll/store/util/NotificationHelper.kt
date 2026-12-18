package com.babyygurll.store.util

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.*
import android.media.RingtoneManager
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.babyygurll.store.MainActivity
import com.babyygurll.store.R

object NotificationHelper {
    private const val TAG = "NotificationHelper"
    private const val CHANNEL_ID = "babyygurll_customer_alerts_v2"
    private const val CHANNEL_NAME = "BabyyGurll Orders & Updates"
    private const val CHANNEL_DESC = "Instant notifications for order confirmation, crafting, Shiprocket dispatch & boutique drops"

    private var cachedBrandBitmap: Bitmap? = null

    fun getBrandLargeIcon(context: Context): Bitmap? {
        cachedBrandBitmap?.let { if (!it.isRecycled) return it }
        return try {
            val size = 192
            val out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(out)
            val launcherDrawable = ContextCompat.getDrawable(context, R.mipmap.ic_launcher)
            if (launcherDrawable != null) {
                launcherDrawable.setBounds(0, 0, size, size)
                launcherDrawable.draw(canvas)
                cachedBrandBitmap = out
                return out
            }
            val raw = BitmapFactory.decodeResource(context.resources, R.mipmap.ic_launcher)
                ?: BitmapFactory.decodeResource(context.resources, R.drawable.ic_launcher_monogram)
                ?: return null
            val scaled = Bitmap.createScaledBitmap(raw, size, size, true)
            cachedBrandBitmap = scaled
            scaled
        } catch (_: Exception) {
            null
        }
    }

    fun initChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val importance = NotificationManager.IMPORTANCE_HIGH
            val channel = NotificationChannel(CHANNEL_ID, CHANNEL_NAME, importance).apply {
                description = CHANNEL_DESC
                enableLights(true)
                lightColor = Color.parseColor("#091E61")
                enableVibration(true)
                vibrationPattern = longArrayOf(0, 220, 140, 220)
                setShowBadge(true)
                lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
            }
            val notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            notificationManager.createNotificationChannel(channel)
        }
    }

    fun hasPermission(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                context,
                android.Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            NotificationManagerCompat.from(context).areNotificationsEnabled()
        }
    }

    fun showNotification(context: Context, id: Int, title: String, message: String): Boolean {
        initChannel(context)

        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }

        val pendingIntentFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }

        val pendingIntent = PendingIntent.getActivity(context, id, intent, pendingIntentFlags)
        val defaultSound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
        val brandBitmap = getBrandLargeIcon(context)

        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_brand_notif)
            .setColor(0xFF091E61.toInt())
            .setSubText("BabyyGurll Boutique")
            .setContentTitle(title)
            .setContentText(message)
            .apply {
                if (brandBitmap != null) setLargeIcon(brandBitmap)
            }
            .setStyle(
                NotificationCompat.BigTextStyle()
                    .setBigContentTitle(title)
                    .bigText(message)
                    .setSummaryText("Handcrafted Crochet Atelier")
            )
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setSound(defaultSound)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)

        return try {
            val notificationManager = NotificationManagerCompat.from(context)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !hasPermission(context)) {
                Log.w(TAG, "Cannot show notification: POST_NOTIFICATIONS permission not granted")
                return false
            }
            notificationManager.notify(id, builder.build())
            Log.d(TAG, "Notification displayed successfully: id=$id, title=$title")
            true
        } catch (e: Exception) {
            Log.e(TAG, "Failed to display notification: ${e.message}", e)
            false
        }
    }
}
