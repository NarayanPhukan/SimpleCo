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
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import com.babyygurll.store.MainActivity
import com.babyygurll.store.data.api.ApiClient
import com.babyygurll.store.data.model.User
import com.babyygurll.store.util.NotificationHelper
import com.google.gson.Gson
import kotlinx.coroutines.*
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.concurrent.TimeUnit

object RenderKeepAliveManager {
    private const val TAG = "StoreKeepAlive"
    private const val JOB_ID = 4102
    private const val PREFS_NAME = "babyygurll_user_prefs"
    private const val KEY_NOTIFIED_IDS = "notified_notification_ids"
    private val gson = Gson()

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
            Log.w(TAG, "Failed to schedule keep-alive job: ${e.message}")
        }
    }

    suspend fun pingAndSyncNotifications(context: Context) = withContext(Dispatchers.IO) {
        // 1. Ping Render backend /api/health so service stays warm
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

        // 2. Poll unread customer notifications & trigger local alerts cleanly
        try {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val userJson = prefs.getString("current_user_json", null)
            val email = try {
                userJson?.let { gson.fromJson(it, User::class.java)?.email }?.takeIf { it.isNotBlank() }
            } catch (_: Exception) { null } ?: "guest@babyygurll.in"

            val res = ApiClient.getService(context).getNotifications(userEmail = email, role = "customer")
            if (res.isSuccessful && res.body() != null) {
                val list = res.body()!!.data
                val alreadyNotified = prefs.getStringSet(KEY_NOTIFIED_IDS, emptySet())?.toMutableSet() ?: mutableSetOf()
                val unreadNew = list.filter { !it.isRead && it.id.isNotBlank() && it.id !in alreadyNotified }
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
                        prefs.edit().putStringSet(KEY_NOTIFIED_IDS, alreadyNotified).apply()
                    }
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Notification sync warning: ${e.message}")
        }
    }
}

class KeepAliveSyncService : Service() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var syncJob: Job? = null

    companion object {
        private const val CHANNEL_ID = "babyygurll_keep_alive_sync"
        private const val NOTIF_ID = 4101
        private const val PING_INTERVAL_MS = 7 * 60 * 1000L // 7 minutes (well under Render 15m sleep)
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
            .setContentTitle("BabyyGurll Live Order Updates")
            .setContentText("Connected for real-time order & dispatch alerts")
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
                RenderKeepAliveManager.pingAndSyncNotifications(applicationContext)
                delay(PING_INTERVAL_MS)
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        return START_STICKY
    }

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
                "Background Connection",
                NotificationManager.IMPORTANCE_MIN
            ).apply {
                description = "Keeps live order status & boutique drops synced cleanly"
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
            RenderKeepAliveManager.pingAndSyncNotifications(applicationContext)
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
