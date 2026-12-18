package com.babyygurll.store.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import com.babyygurll.store.MainActivity
import com.babyygurll.store.R
import com.babyygurll.store.data.api.ApiClient
import com.babyygurll.store.data.model.StoreNotification
import com.babyygurll.store.data.model.User
import com.babyygurll.store.util.NotificationHelper
import com.google.gson.Gson
import kotlinx.coroutines.*
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.BufferedReader
import java.io.InputStreamReader
import java.util.concurrent.TimeUnit

object RenderKeepAliveManager {
    private const val TAG = "StoreKeepAlive"
    private const val JOB_ID = 4102
    private const val PREFS_NAME = "babyygurll_user_prefs"
    private const val KEY_NOTIFIED_IDS = "notified_notification_ids"
    private const val KEY_TOKEN = "auth_jwt_token"
    private val gson = Gson()

    private val pingClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .build()
    }

    private val sseClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(90, TimeUnit.SECONDS) // Backend sends keepalive every 40s
            .retryOnConnectionFailure(true)
            .build()
    }

    fun startKeepAlive(context: Context) {
        schedulePeriodicJob(context)
        try {
            val intent = Intent(context, KeepAliveSyncService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Foreground keep-alive deferred to JobScheduler: ${e.message}")
        }
    }

    fun schedulePeriodicJob(context: Context) {
        try {
            val scheduler = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as? JobScheduler ?: return
            val existing = scheduler.getPendingJob(JOB_ID)
            if (existing != null) return

            val component = ComponentName(context, RenderPingJobService::class.java)
            val jobInfo = JobInfo.Builder(JOB_ID, component)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(15 * 60 * 1000L)
                .setPersisted(true)
                .build()
            scheduler.schedule(jobInfo)
        } catch (e: Exception) {
            Log.w(TAG, "Failed to schedule keep-alive job: ${e.message}")
        }
    }

    private fun resolveUserEmailAndToken(context: Context): Pair<String, String> {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val userJson = prefs.getString("current_user_json", null)
        val email = try {
            userJson?.let { gson.fromJson(it, User::class.java)?.email }?.takeIf { it.isNotBlank() }
        } catch (_: Exception) { null } ?: "guest@babyygurll.in"
        val token = prefs.getString(KEY_TOKEN, "") ?: ""
        return Pair(email.trim().lowercase(), token)
    }

    private fun displayIfNew(context: Context, list: List<StoreNotification>) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val alreadyNotified = prefs.getStringSet(KEY_NOTIFIED_IDS, emptySet())?.toMutableSet() ?: mutableSetOf()
        val unreadNew = list.filter { !it.isRead && it.id.isNotBlank() && it.id !in alreadyNotified }
        if (unreadNew.isEmpty()) return

        var changed = false
        for (notif in unreadNew.take(3)) {
            val displayed = NotificationHelper.showNotification(
                context,
                notif.id.hashCode(),
                notif.title,
                notif.message
            )
            if (displayed) {
                alreadyNotified.add(notif.id)
                changed = true
            }
        }
        if (changed) {
            prefs.edit().putStringSet(KEY_NOTIFIED_IDS, alreadyNotified).apply()
        }
    }

    suspend fun pingHealth(context: Context) = withContext(Dispatchers.IO) {
        try {
            val apiUrl = ApiClient.getServerUrl(context).trimEnd('/')
            val rootHealth = apiUrl.replace("/api", "") + "/api/health"
            val req = Request.Builder().url(rootHealth).get().build()
            pingClient.newCall(req).execute().use { res ->
                Log.d(TAG, "Render keep-alive health ping -> HTTP ${res.code}")
            }
        } catch (e: Exception) {
            Log.w(TAG, "Health ping warning: ${e.message}")
        }
    }

    suspend fun syncNotifications(context: Context) = withContext(Dispatchers.IO) {
        try {
            val (email, _) = resolveUserEmailAndToken(context)
            val res = ApiClient.getService(context).getNotifications(userEmail = email, role = "customer")
            if (res.isSuccessful && res.body() != null) {
                displayIfNew(context, res.body()!!.data)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Notification sync warning: ${e.message}")
        }
    }

    suspend fun runSseStream(context: Context) = withContext(Dispatchers.IO) {
        val (email, token) = resolveUserEmailAndToken(context)
        val apiBase = ApiClient.getServerUrl(context).trimEnd('/')
        val streamUrl = "$apiBase/notifications/stream?role=customer&userEmail=${Uri.encode(email)}"

        val reqBuilder = Request.Builder()
            .url(streamUrl)
            .header("Accept", "text/event-stream")
            .header("Cache-Control", "no-cache")
        if (token.isNotBlank()) {
            reqBuilder.header("Authorization", "Bearer $token")
        }

        sseClient.newCall(reqBuilder.build()).execute().use { response ->
            if (!response.isSuccessful) {
                Log.w(TAG, "SSE connect HTTP ${response.code}")
                return@withContext
            }
            val body = response.body ?: return@withContext
            val reader = BufferedReader(InputStreamReader(body.byteStream()))
            var currentEvent = ""
            while (currentCoroutineContext().isActive) {
                val line = reader.readLine() ?: break
                when {
                    line.startsWith("event:") -> currentEvent = line.substringAfter("event:").trim()
                    line.startsWith("data:") -> {
                        val jsonStr = line.substringAfter("data:").trim()
                        if (jsonStr.startsWith("{") && (currentEvent.isEmpty() || currentEvent == "notification")) {
                            try {
                                val notif = gson.fromJson(jsonStr, StoreNotification::class.java)
                                if (notif != null) {
                                    displayIfNew(context, listOf(notif))
                                }
                            } catch (e: Exception) {
                                Log.w(TAG, "SSE parse note: ${e.message}")
                            }
                        }
                        currentEvent = ""
                    }
                    line.isBlank() -> currentEvent = ""
                }
            }
        }
    }
}

class KeepAliveSyncService : Service() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var pollJob: Job? = null
    private var sseJob: Job? = null
    private var healthJob: Job? = null

    companion object {
        private const val CHANNEL_ID = "babyygurll_keep_alive_sync_v2"
        private const val NOTIF_ID = 4101
        private const val NOTIF_POLL_MS = 30_000L // Fast 30s backup poll when SSE disconnects
        private const val HEALTH_PING_MS = 6 * 60 * 1000L // 6-min Render keep-alive ping
    }

    override fun onCreate() {
        super.onCreate()
        createSilentChannel()
        val openIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification: Notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_brand_notif)
            .setColor(0xFF091E61.toInt())
            .apply {
                NotificationHelper.getBrandLargeIcon(this@KeepAliveSyncService)?.let { setLargeIcon(it) }
            }
            .setContentTitle("BabyyGurll Boutique")
            .setContentText("Live order & dispatch updates active")
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setBadgeIconType(NotificationCompat.BADGE_ICON_NONE)
            .setShowWhen(false)
            .setSilent(true)
            .setOngoing(true)
            .setContentIntent(openIntent)
            .build()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            startForeground(NOTIF_ID, notification)
        }

        sseJob = serviceScope.launch {
            while (isActive) {
                try {
                    RenderKeepAliveManager.runSseStream(applicationContext)
                } catch (e: Exception) {
                    Log.w("StoreKeepAlive", "SSE stream interrupted, reconnecting: ${e.message}")
                }
                delay(6_000L)
            }
        }

        pollJob = serviceScope.launch {
            while (isActive) {
                RenderKeepAliveManager.syncNotifications(applicationContext)
                delay(NOTIF_POLL_MS)
            }
        }

        healthJob = serviceScope.launch {
            while (isActive) {
                RenderKeepAliveManager.pingHealth(applicationContext)
                delay(HEALTH_PING_MS)
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        return START_STICKY
    }

    override fun onDestroy() {
        sseJob?.cancel()
        pollJob?.cancel()
        healthJob?.cancel()
        serviceScope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun createSilentChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Live Order Connection",
                NotificationManager.IMPORTANCE_MIN
            ).apply {
                description = "Keeps live order alerts & dispatch status connected"
                setShowBadge(false)
                setSound(null, null)
            }
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(channel)
        }
    }
}

class RenderPingJobService : JobService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onStartJob(params: JobParameters?): Boolean {
        scope.launch {
            RenderKeepAliveManager.pingHealth(applicationContext)
            RenderKeepAliveManager.syncNotifications(applicationContext)
            jobFinished(params, false)
        }
        return true
    }

    override fun onStopJob(params: JobParameters?): Boolean = true
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED || action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            RenderKeepAliveManager.schedulePeriodicJob(context)
        }
    }
}
