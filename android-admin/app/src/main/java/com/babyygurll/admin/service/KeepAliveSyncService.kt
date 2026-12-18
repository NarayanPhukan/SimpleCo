package com.babyygurll.admin.service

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
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import com.babyygurll.admin.MainActivity
import com.babyygurll.admin.R
import com.babyygurll.admin.data.api.NetworkModule
import com.babyygurll.admin.data.model.AdminNotification
import com.babyygurll.admin.data.repository.PreferencesManager
import com.babyygurll.admin.util.NotificationHelper
import com.google.gson.Gson
import kotlinx.coroutines.*
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.BufferedReader
import java.io.InputStreamReader
import java.util.concurrent.TimeUnit

object AdminKeepAliveManager {
    private const val TAG = "AdminKeepAlive"
    private const val JOB_ID = 5202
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
            .readTimeout(90, TimeUnit.SECONDS) // Backend heartbeat every 40s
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
            Log.w(TAG, "Failed to schedule admin keep-alive job: ${e.message}")
        }
    }

    private fun displayIfNew(context: Context, prefs: PreferencesManager, list: List<AdminNotification>) {
        val alreadyNotified = prefs.notifiedNotificationIds.toMutableSet()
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
            prefs.notifiedNotificationIds = alreadyNotified
        }
    }

    suspend fun pingHealth(context: Context) = withContext(Dispatchers.IO) {
        val prefs = PreferencesManager(context)
        try {
            val baseUrl = prefs.serverUrl.trimEnd('/')
            val req = Request.Builder().url("$baseUrl/api/health").get().build()
            pingClient.newCall(req).execute().use { res ->
                Log.d(TAG, "Admin Render keep-alive ping -> HTTP ${res.code}")
            }
        } catch (e: Exception) {
            Log.w(TAG, "Health ping warning: ${e.message}")
        }
    }

    suspend fun syncAdminAlerts(context: Context) = withContext(Dispatchers.IO) {
        val prefs = PreferencesManager(context)
        if (prefs.adminToken.isBlank()) return@withContext
        try {
            val res = NetworkModule.getApiService().getNotifications(role = "admin")
            val body = res.body()
            if (res.isSuccessful && body != null) {
                displayIfNew(context, prefs, body.data)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Admin notification sync warning: ${e.message}")
        }
    }

    suspend fun runSseStream(context: Context) = withContext(Dispatchers.IO) {
        val prefs = PreferencesManager(context)
        val token = prefs.adminToken
        if (token.isBlank()) return@withContext

        val baseUrl = prefs.serverUrl.trimEnd('/')
        val req = Request.Builder()
            .url("$baseUrl/api/notifications/stream?role=admin")
            .header("Accept", "text/event-stream")
            .header("Cache-Control", "no-cache")
            .header("Authorization", "Bearer $token")
            .build()

        sseClient.newCall(req).execute().use { response ->
            if (!response.isSuccessful) {
                Log.w(TAG, "Admin SSE connect HTTP ${response.code}")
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
                                val notif = gson.fromJson(jsonStr, AdminNotification::class.java)
                                if (notif != null) {
                                    displayIfNew(context, prefs, listOf(notif))
                                }
                            } catch (e: Exception) {
                                Log.w(TAG, "Admin SSE parse note: ${e.message}")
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
    private var sseJob: Job? = null
    private var pollJob: Job? = null
    private var healthJob: Job? = null

    companion object {
        private const val CHANNEL_ID = "babyygurll_admin_keep_alive_v2"
        private const val NOTIF_ID = 5201
        private const val POLL_INTERVAL_MS = 25_000L // Fast 25s backup poll when SSE disconnects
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
            .setContentTitle("BabyyGurll Studio Admin")
            .setContentText("Listening in real-time for orders & custom requests")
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
                    val prefs = PreferencesManager(applicationContext)
                    if (prefs.adminToken.isNotBlank()) {
                        AdminKeepAliveManager.runSseStream(applicationContext)
                    }
                } catch (e: Exception) {
                    Log.w("AdminKeepAlive", "SSE stream interrupted, reconnecting: ${e.message}")
                }
                delay(6_000L)
            }
        }

        pollJob = serviceScope.launch {
            while (isActive) {
                AdminKeepAliveManager.syncAdminAlerts(applicationContext)
                delay(POLL_INTERVAL_MS)
            }
        }

        healthJob = serviceScope.launch {
            while (isActive) {
                AdminKeepAliveManager.pingHealth(applicationContext)
                delay(HEALTH_PING_MS)
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = START_STICKY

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
                "Studio Live Monitor",
                NotificationManager.IMPORTANCE_MIN
            ).apply {
                description = "Keeps Render backend warm and receives live studio order alerts"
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
            AdminKeepAliveManager.pingHealth(applicationContext)
            AdminKeepAliveManager.syncAdminAlerts(applicationContext)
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
            AdminKeepAliveManager.schedulePeriodicJob(context)
        }
    }
}
