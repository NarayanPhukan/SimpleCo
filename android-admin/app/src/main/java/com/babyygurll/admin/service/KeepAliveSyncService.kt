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
import com.babyygurll.admin.data.api.NetworkModule
import com.babyygurll.admin.data.repository.PreferencesManager
import com.babyygurll.admin.util.NotificationHelper
import kotlinx.coroutines.*
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.concurrent.TimeUnit

object AdminKeepAliveManager {
    private const val TAG = "AdminKeepAlive"
    private const val JOB_ID = 5202

    private val pingClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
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
            Log.w(TAG, "Foreground keep-alive defer to JobScheduler: ${e.message}")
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

    suspend fun pingAndSyncAdminAlerts(context: Context) = withContext(Dispatchers.IO) {
        val prefs = PreferencesManager(context)
        // 1. Keep Render awake via /api/health
        try {
            val baseUrl = prefs.serverUrl.trimEnd('/')
            val req = Request.Builder().url("$baseUrl/api/health").get().build()
            pingClient.newCall(req).execute().use { res ->
                Log.d(TAG, "Admin Render keep-alive ping -> HTTP ${res.code}")
            }
        } catch (e: Exception) {
            Log.w(TAG, "Health ping warning: ${e.message}")
        }

        // 2. Poll admin notifications when JWT session exists
        if (prefs.adminToken.isBlank()) return@withContext
        try {
            val res = NetworkModule.getApiService().getNotifications(role = "admin")
            val body = res.body()
            if (res.isSuccessful && body != null) {
                val alreadyNotified = prefs.notifiedNotificationIds.toMutableSet()
                val unreadNew = body.data.filter { !it.isRead && it.id.isNotBlank() && it.id !in alreadyNotified }
                if (unreadNew.isNotEmpty()) {
                    val latest = unreadNew.first()
                    val displayed = NotificationHelper.showNotification(
                        context,
                        latest.id.hashCode(),
                        latest.title,
                        latest.message
                    )
                    if (displayed) {
                        alreadyNotified.addAll(unreadNew.map { it.id })
                        prefs.notifiedNotificationIds = alreadyNotified
                    }
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Admin notification sync warning: ${e.message}")
        }
    }
}

class KeepAliveSyncService : Service() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var syncJob: Job? = null

    companion object {
        private const val CHANNEL_ID = "babyygurll_admin_keep_alive"
        private const val NOTIF_ID = 5201
        private const val PING_INTERVAL_MS = 7 * 60 * 1000L // Every 7 mins (Render stays active 24/7)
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
            .setSmallIcon(android.R.drawable.stat_notify_sync)
            .setContentTitle("BabyyGurll Studio Live Monitor")
            .setContentText("Listening for new orders & custom commission alerts")
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setSilent(true)
            .setOngoing(true)
            .setContentIntent(openIntent)
            .build()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            startForeground(NOTIF_ID, notification)
        }

        syncJob = serviceScope.launch {
            while (isActive) {
                AdminKeepAliveManager.pingAndSyncAdminAlerts(applicationContext)
                delay(PING_INTERVAL_MS)
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = START_STICKY

    override fun onDestroy() {
        syncJob?.cancel()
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
                description = "Keeps Render backend warm and checks studio order alerts"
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
            AdminKeepAliveManager.pingAndSyncAdminAlerts(applicationContext)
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
