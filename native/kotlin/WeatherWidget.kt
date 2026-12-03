package com.ofoqshari.bz
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.widget.RemoteViews
class WeatherWidget : AppWidgetProvider() {
 override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) { ids.forEach { update(c,m,it) } }
 companion object {
  fun refreshAll(c: Context) { val m=AppWidgetManager.getInstance(c); m.getAppWidgetIds(ComponentName(c,WeatherWidget::class.java)).forEach { update(c,m,it) } }
  private fun update(c: Context,m: AppWidgetManager,id: Int) {
   val layout=c.resources.getIdentifier("weather_widget","layout",c.packageName); if(layout==0)return
   val p=c.getSharedPreferences("ofoq_weather",Context.MODE_PRIVATE); val v=RemoteViews(c.packageName,layout)
   fun rid(n:String)=c.resources.getIdentifier(n,"id",c.packageName)
   v.setTextViewText(rid("weather_widget_city"),p.getString("city","شهر انتخاب‌شده"))
   val t=p.getString("temperature","—") ?: "—"
   v.setTextViewText(rid("weather_widget_temp"),if(t=="—")"—" else "$t°")
   v.setTextViewText(rid("weather_widget_desc"),p.getString("description","برای دریافت وضعیت، افق شرعی را باز کنید"))
   v.setTextViewText(rid("weather_widget_updated"),p.getString("updated",""))
   val launch=c.packageManager.getLaunchIntentForPackage(c.packageName)
   if(launch!=null)v.setOnClickPendingIntent(rid("weather_widget_root"),android.app.PendingIntent.getActivity(c,5101,launch,android.app.PendingIntent.FLAG_IMMUTABLE or android.app.PendingIntent.FLAG_UPDATE_CURRENT))
   m.updateAppWidget(id,v)
  }
 }
}
