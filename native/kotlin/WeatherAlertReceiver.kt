package com.ofoqshari.bz
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
object WeatherAlerts {
 private const val ACTION="com.ofoqshari.bz.WEATHER_CHECK"
 private const val CHANNEL="ofoq_weather_alerts"
 private const val INTERVAL=6L*60L*60L*1000L
 fun schedule(c:Context) {
  val p=c.getSharedPreferences("ofoq_weather",Context.MODE_PRIVATE); if(!p.getBoolean("alerts_enabled",true))return
  val pi=PendingIntent.getBroadcast(c,5201,Intent(c,WeatherAlertReceiver::class.java).setAction(ACTION),PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  c.getSystemService(AlarmManager::class.java).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,System.currentTimeMillis()+INTERVAL,pi)
 }
 fun cancel(c:Context) {
  val pi=PendingIntent.getBroadcast(c,5201,Intent(c,WeatherAlertReceiver::class.java).setAction(ACTION),PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  c.getSystemService(AlarmManager::class.java).cancel(pi)
 }
 fun check(c:Context, done:()->Unit) {
  val p=c.getSharedPreferences("ofoq_weather",Context.MODE_PRIVATE)
  if(!p.getBoolean("alerts_enabled",true)){done();return}
  val lat=p.getString("lat",null)?.toDoubleOrNull()
  val lon=p.getString("lon",null)?.toDoubleOrNull()
  if(lat==null||lon==null){done();return}
  Thread {
   try {
    val u=URL("https://api.open-meteo.com/v1/forecast?latitude=$lat&longitude=$lon&current=temperature_2m,weather_code&timezone=auto")
    val cn=u.openConnection() as HttpURLConnection;cn.connectTimeout=10000;cn.readTimeout=10000
    val body=cn.inputStream.bufferedReader().use{it.readText()};cn.disconnect()
    val cur=JSONObject(body).getJSONObject("current");val temp=cur.getDouble("temperature_2m");val code=cur.getInt("weather_code")
    val oldTemp=p.getFloat("last_temp",Float.NaN).toDouble();val oldCode=p.getInt("last_code",-1);val now=System.currentTimeMillis()
    val rain=code in 51..99 && oldCode !in 51..99
    val changed=!oldTemp.isNaN() && kotlin.math.abs(temp-oldTemp)>=6.0
    val cooldown=now-p.getLong("last_alert",0L)>=6L*60L*60L*1000L
    p.edit().putFloat("last_temp",temp.toFloat()).putInt("last_code",code).apply()
    if((rain||changed)&&cooldown){
     notify(c,p.getString("city","شهر انتخاب‌شده")?:"شهر انتخاب‌شده",if(rain)"بارش در منطقه شما آغاز شده یا شدت گرفته است." else "دمای هوا نسبت به بررسی قبلی تغییر محسوسی داشته است.",temp)
     p.edit().putLong("last_alert",now).apply()
    }
    p.edit().putString("temperature",String.format(Locale.US,"%.0f",temp)).putString("description",desc(code)).putString("updated","به‌روزرسانی خودکار").apply()
    WeatherWidget.refreshAll(c)
   } catch(_:Exception) {
   } finally { schedule(c);done() }
  }.start()
 }
 private fun desc(code:Int)=when(code){0->"آسمان صاف";1,2,3->"کمی تا نیمه‌ابری";45,48->"مه‌آلود";in 51..67,in 80..82->"بارانی";in 71..77,in 85..86->"برفی";in 95..99->"رعدوبرق";else->"وضعیت هوا"}
 private fun notify(c:Context,city:String,msg:String,temp:Double) {
  if(Build.VERSION.SDK_INT>=26)c.getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel(CHANNEL,"هشدارهای آب‌وهوا",NotificationManager.IMPORTANCE_DEFAULT))
  val launch=c.packageManager.getLaunchIntentForPackage(c.packageName)
  val pi=if(launch!=null)PendingIntent.getActivity(c,5202,launch,PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)else null
  val n=NotificationCompat.Builder(c,CHANNEL).setSmallIcon(android.R.drawable.ic_menu_compass).setContentTitle("افق شرعی · هشدار آب‌وهوا").setContentText("$city: $msg").setStyle(NotificationCompat.BigTextStyle().bigText("$city\n$msg\nدمای فعلی: ${temp.toInt()}°")).setContentIntent(pi).setAutoCancel(true).setOnlyAlertOnce(true).build()
  try{NotificationManagerCompat.from(c).notify(5203,n)}catch(_:SecurityException){}
 }
}
class WeatherAlertReceiver:BroadcastReceiver(){override fun onReceive(c:Context,i:Intent){if(i.action=="com.ofoqshari.bz.WEATHER_CHECK"){val pending=goAsync();WeatherAlerts.check(c){pending.finish()}}}}
