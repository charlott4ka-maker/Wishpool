// Wishpool home-screen widgets (Premium): the nearest occasion, what is coming
// up, your own wishes, and a shortcut for a link you copied in a shop.
// The app writes one JSON string under "wp_widget" into the App Group
// (src/settings/WidgetSync.tsx) and every word comes with it, so nothing here
// is translated in Swift. Days are counted here, so a countdown moves at
// midnight without the app being opened.
import SwiftUI
import UIKit
import WidgetKit

let appGroup = "group.app.wishpool.ios"
let raised = Color(red: 0x1E / 255, green: 0x22 / 255, blue: 0x28 / 255)
let t2 = Color(red: 0x8B / 255, green: 0x93 / 255, blue: 0xA3 / 255)
let blue = Color(red: 0x0A / 255, green: 0x82 / 255, blue: 0xF9 / 255)

struct Occasion: Codable {
  let roomId: String
  let name: String
  /// "Birthday", "Anniversary" or the room's own event title, already translated
  let kind: String
  /// the line under the big number ("until the birthday"), already translated
  let cap: String
  /// a birthday travels as MM-DD and comes round every year; anything else as a full date
  let md: String?
  let date: String?
  let color: String
  let initial: String
  let sticker: String?
}

struct WishList: Codable { let n: Int; let stickers: [String] }

struct Payload: Codable {
  let premium: Int
  let lang: String
  let next: Occasion?
  let soon: [Occasion]
  let wishes: WishList
  let s: [String: String]
}

func load() -> Payload? {
  guard let raw = UserDefaults(suiteName: appGroup)?.string(forKey: "wp_widget"), let data = raw.data(using: .utf8) else { return nil }
  return try? JSONDecoder().decode(Payload.self, from: data)
}

func color(_ hex: String) -> Color {
  var v: UInt64 = 0
  Scanner(string: hex.replacingOccurrences(of: "#", with: "")).scanHexInt64(&v)
  return Color(red: Double((v >> 16) & 255) / 255, green: Double((v >> 8) & 255) / 255, blue: Double(v & 255) / 255)
}

func startOfToday() -> Date { Calendar.current.startOfDay(for: Date()) }

/// days from today to the next "MM-DD" (this year or next)
func daysToMonthDay(_ md: String, from today: Date) -> Int? {
  let p = md.split(separator: "-").compactMap { Int($0) }
  guard p.count == 2 else { return nil }
  let cal = Calendar.current
  var c = cal.dateComponents([.year], from: today); c.month = p[0]; c.day = p[1]
  guard var d = cal.date(from: c) else { return nil }
  if d < today { c.year = (c.year ?? 0) + 1; d = cal.date(from: c) ?? d }
  return cal.dateComponents([.day], from: today, to: d).day
}

func daysToDate(_ iso: String, from today: Date) -> Int? {
  let p = iso.split(separator: "-").compactMap { Int($0) }
  guard p.count == 3 else { return nil }
  var c = DateComponents(); c.year = p[0]; c.month = p[1]; c.day = p[2]
  guard let d = Calendar.current.date(from: c) else { return nil }
  return Calendar.current.dateComponents([.day], from: today, to: d).day
}

/// how many days are left, counted here so it is right after midnight
func daysLeft(_ o: Occasion, _ today: Date) -> Int? {
  if let md = o.md, !md.isEmpty { return daysToMonthDay(md, from: today) }
  if let d = o.date, !d.isEmpty { return daysToDate(d, from: today) }
  return nil
}

func dayWord(_ n: Int, _ lang: String) -> String {
  if lang == "en" { return n == 1 ? "day" : "days" }
  let f = lang == "uk" ? ["день", "дні", "днів"] : ["день", "дня", "дней"]
  let m10 = n % 10, m100 = n % 100
  if m10 == 1 && m100 != 11 { return f[0] }
  if m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) { return f[1] }
  return f[2]
}

/// the widget gallery's own words: it is read before any data exists, so these
/// follow the phone's language rather than the app's
func loc(_ ru: String, _ uk: String, _ en: String) -> String {
  let l = Locale.preferredLanguages.first ?? "en"
  return l.hasPrefix("ru") ? ru : l.hasPrefix("uk") ? uk : en
}

struct Entry: TimelineEntry { let date: Date; let p: Payload? }

struct Provider: TimelineProvider {
  func placeholder(in context: Context) -> Entry { Entry(date: Date(), p: nil) }
  func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
    completion(Entry(date: Date(), p: load()))
  }
  func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
    let p = load()
    let today = startOfToday()
    // one entry per midnight for a week, so the countdown moves on its own
    let days = (0..<7).compactMap { i in Calendar.current.date(byAdding: .day, value: i, to: today) }
    let entries = [Entry(date: Date(), p: p)] + days.dropFirst().map { Entry(date: $0, p: p) }
    completion(Timeline(entries: entries, policy: .atEnd))
  }
}

// MARK: - pieces

/// the room's colour as a soft light out of the top right corner, the way the
/// widgets are drawn in Figma
struct TintGlow: View {
  var tint: String? = nil
  var body: some View {
    ZStack {
      raised
      GeometryReader { g in
        let c = tint.flatMap { $0.isEmpty ? nil : color($0) } ?? blue
        let side = max(g.size.width, g.size.height) * 1.6
        Circle()
          .fill(RadialGradient(colors: [c.opacity(0.85), c.opacity(0.28), c.opacity(0)], center: .center, startRadius: 0, endRadius: side / 2))
          .frame(width: side, height: side)
          .position(x: g.size.width * 0.92, y: g.size.height * 0.02)
      }
    }
  }
}

/// a sticker the app bundled as stk_<name>; older wishes may hold a plain emoji
struct Sticker: View {
  let id: String?
  var side: CGFloat
  var body: some View {
    if let id, id.hasPrefix("stk:"), let ui = UIImage(named: "stk_" + id.dropFirst(4)) {
      Image(uiImage: ui).resizable().scaledToFit().frame(width: side, height: side)
    } else if let id, !id.isEmpty, !id.hasPrefix("stk:") {
      Text(id).font(.system(size: side * 0.7))
    } else {
      Color.clear.frame(width: side, height: side)
    }
  }
}

struct Avatar: View {
  let initial: String
  let tint: Color
  let size: CGFloat
  var body: some View {
    Text(initial).font(.system(size: size * 0.44, weight: .bold)).foregroundColor(.white)
      .frame(width: size, height: size).background(Circle().fill(tint))
  }
}

/// the days badge on a row: the nearest one in our blue, the rest quiet
struct DaysPill: View {
  let text: String
  var accent: Bool = false
  var body: some View {
    Text(text).font(.system(size: 12, weight: .semibold))
      .foregroundColor(accent ? .white : t2)
      .lineLimit(1)
      .padding(.horizontal, 8).padding(.vertical, 4)
      .background(Capsule().fill(accent ? blue : Color.white.opacity(0.08)))
  }
}

/// Not Premium (or no data yet): a crown and one line, a tap opens the paywall
struct Locked: View {
  let text: String
  var body: some View {
    VStack(spacing: 8) {
      Image(systemName: "crown.fill").font(.system(size: 22, weight: .semibold)).foregroundColor(.white)
      Text(text).font(.system(size: 13, weight: .semibold)).foregroundColor(.white).multilineTextAlignment(.center)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }
}

struct Empty: View {
  let symbol: String
  let text: String
  var body: some View {
    VStack(spacing: 8) {
      Image(systemName: symbol).font(.system(size: 22, weight: .semibold)).foregroundColor(t2)
      Text(text).font(.system(size: 13, weight: .semibold)).foregroundColor(t2).multilineTextAlignment(.center)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }
}

// MARK: - the nearest occasion

struct NextView: View {
  let entry: Entry
  var body: some View {
    let p = entry.p
    let today = startOfToday()
    let o = p?.next
    let n = o.flatMap { daysLeft($0, today) }
    Group {
      if let p, p.premium == 1 {
        if let o, let n {
          VStack(alignment: .leading, spacing: 0) {
            Avatar(initial: o.initial, tint: color(o.color), size: 30)
            Text(o.name).font(.system(size: 14, weight: .heavy)).foregroundColor(.white)
              .lineLimit(1).minimumScaleFactor(0.7).padding(.top, 6)
            Spacer(minLength: 8)
            if n == 0 {
              Text(p.s["today"] ?? "Today").font(.system(size: 28, weight: .heavy)).foregroundColor(.white)
                .lineLimit(1).minimumScaleFactor(0.6)
            } else {
              HStack(alignment: .firstTextBaseline, spacing: 5) {
                Text("\(n)").font(.system(size: 40, weight: .heavy)).foregroundColor(.white)
                Text(dayWord(n, p.lang)).font(.system(size: 15, weight: .bold)).foregroundColor(.white.opacity(0.9))
              }
              .lineLimit(1).minimumScaleFactor(0.6)
            }
            Text(o.cap).font(.system(size: 11, weight: .medium)).foregroundColor(.white.opacity(0.6))
              .lineLimit(1).minimumScaleFactor(0.7)
          }
          .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
          .overlay(alignment: .topTrailing) {
            Sticker(id: o.sticker, side: 76).offset(x: 22, y: -14)
          }
        } else {
          Empty(symbol: "calendar", text: p.s["nextEmpty"] ?? "Add a date to a room")
        }
      } else {
        Locked(text: p?.s["locked"] ?? "Premium")
      }
    }
    .widgetURL(URL(string: entry.p?.premium != 1
      ? "wishpool://paywall?src=widget"
      : entry.p?.next.map { "wishpool://room/\($0.roomId)?src=widget" } ?? "wishpool://room/new?src=widget"))
    .containerBackground(for: .widget) { TintGlow(tint: entry.p?.premium == 1 ? entry.p?.next?.color : nil) }
  }
}

struct NextWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "next", provider: Provider()) { NextView(entry: $0) }
      .configurationDisplayName(loc("Ближайший праздник", "Найближче свято", "Next occasion"))
      .description(loc("Сколько дней до ближайшей даты в твоих комнатах.", "Скільки днів до найближчої дати у твоїх кімнатах.", "How long until the nearest date in your rooms."))
      .supportedFamilies([.systemSmall])
  }
}

// MARK: - what is coming up

struct SoonView: View {
  let entry: Entry
  var body: some View {
    let p = entry.p
    let today = startOfToday()
    Group {
      if let p, p.premium == 1 {
        let rows = p.soon.compactMap { o -> (Occasion, Int)? in daysLeft(o, today).map { (o, $0) } }
        if rows.isEmpty {
          Empty(symbol: "calendar", text: p.s["soonEmpty"] ?? "Nothing coming up yet")
        } else {
          VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top) {
              Text(p.s["soonTitle"] ?? "Coming up").font(.system(size: 15, weight: .heavy)).foregroundColor(.white)
              Spacer(minLength: 8)
              Sticker(id: rows.first?.0.sticker, side: 26)
            }
            Spacer(minLength: 6)
            ForEach(Array(rows.enumerated()), id: \.offset) { i, row in
              HStack(spacing: 8) {
                Avatar(initial: row.0.initial, tint: color(row.0.color), size: 22)
                Text(row.0.name).font(.system(size: 13, weight: .bold)).foregroundColor(.white).lineLimit(1)
                Text(row.0.kind).font(.system(size: 13, weight: .medium)).foregroundColor(t2).lineLimit(1)
                Spacer(minLength: 6)
                DaysPill(text: row.1 == 0 ? (p.s["today"] ?? "Today") : "\(row.1) \(dayWord(row.1, p.lang))", accent: i == 0)
              }
              if i < rows.count - 1 { Spacer(minLength: 4) }
            }
          }
          .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
      } else {
        Locked(text: p?.s["locked"] ?? "Premium")
      }
    }
    .widgetURL(URL(string: entry.p?.premium != 1
      ? "wishpool://paywall?src=widget"
      : entry.p?.soon.first.map { "wishpool://room/\($0.roomId)?src=widget" } ?? "wishpool://room/new?src=widget"))
    .containerBackground(for: .widget) { TintGlow(tint: entry.p?.premium == 1 ? entry.p?.soon.first?.color : nil) }
  }
}

struct SoonWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "soon", provider: Provider()) { SoonView(entry: $0) }
      .configurationDisplayName(loc("Скоро праздники", "Скоро свята", "Coming up"))
      .description(loc("Ближайшие даты из твоих комнат списком.", "Найближчі дати з твоїх кімнат списком.", "The nearest dates from your rooms, as a list."))
      .supportedFamilies([.systemMedium])
  }
}

// MARK: - your own wishes

struct WishesView: View {
  let entry: Entry
  var body: some View {
    let p = entry.p
    Group {
      if let p, p.premium == 1 {
        if p.wishes.n == 0 {
          Empty(symbol: "star", text: p.s["wishesEmpty"] ?? "Add your first wish")
        } else {
          VStack(alignment: .leading, spacing: 10) {
            HStack {
              Text(p.s["wishesTitle"] ?? "My wishes").font(.system(size: 13, weight: .semibold)).foregroundColor(t2).lineLimit(1)
              Spacer(minLength: 6)
              Text("\(p.wishes.n)").font(.system(size: 15, weight: .heavy)).foregroundColor(.white)
            }
            let tiles = Array(p.wishes.stickers.prefix(4))
            VStack(spacing: 6) {
              ForEach(0..<2, id: \.self) { row in
                HStack(spacing: 6) {
                  ForEach(0..<2, id: \.self) { col in
                    let i = row * 2 + col
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                      .fill(Color.white.opacity(0.07))
                      .overlay { if i < tiles.count { Sticker(id: tiles[i], side: 32) } }
                  }
                }
              }
            }
          }
          .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
      } else {
        Locked(text: p?.s["locked"] ?? "Premium")
      }
    }
    .widgetURL(URL(string: entry.p?.premium != 1 ? "wishpool://paywall?src=widget" : "wishpool://?src=widget"))
    .containerBackground(for: .widget) { TintGlow() }
  }
}

struct WishesWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "wishes", provider: Provider()) { WishesView(entry: $0) }
      .configurationDisplayName(loc("Мои желания", "Мої бажання", "My wishes"))
      .description(loc("Сколько желаний в твоём списке.", "Скільки бажань у твоєму списку.", "How many wishes are on your list."))
      .supportedFamilies([.systemSmall])
  }
}

// MARK: - a link you copied in a shop

struct PasteView: View {
  let entry: Entry
  var body: some View {
    let p = entry.p
    Group {
      if let p, p.premium == 1 {
        VStack(alignment: .leading, spacing: 0) {
          Sticker(id: "stk:gift", side: 44)
          Spacer(minLength: 8)
          Text(p.s["pasteTitle"] ?? "Found something in a store?")
            .font(.system(size: 15, weight: .heavy)).foregroundColor(.white)
            .fixedSize(horizontal: false, vertical: true)
            .lineLimit(2).minimumScaleFactor(0.8)
          HStack(spacing: 6) {
            Image(systemName: "doc.on.clipboard").font(.system(size: 12, weight: .bold))
            Text(p.s["pasteBtn"] ?? "Paste").font(.system(size: 13, weight: .bold)).lineLimit(1)
          }
          .foregroundColor(.white)
          .frame(maxWidth: .infinity)
          .padding(.vertical, 8)
          .background(Capsule().fill(blue))
          .padding(.top, 10)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      } else {
        Locked(text: p?.s["locked"] ?? "Premium")
      }
    }
    .widgetURL(URL(string: entry.p?.premium != 1 ? "wishpool://paywall?src=widget" : "wishpool://wish/new?paste=1&src=widget"))
    .containerBackground(for: .widget) { TintGlow() }
  }
}

struct PasteWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "paste", provider: Provider()) { PasteView(entry: $0) }
      .configurationDisplayName(loc("Быстрое желание", "Швидке бажання", "Quick wish"))
      .description(loc("Вставь скопированную ссылку на товар в новое желание.", "Встав скопійоване посилання на товар у нове бажання.", "Paste a product link you copied into a new wish."))
      .supportedFamilies([.systemSmall])
  }
}

@main
struct WishpoolWidgets: WidgetBundle {
  var body: some Widget {
    NextWidget()
    SoonWidget()
    WishesWidget()
    PasteWidget()
  }
}
