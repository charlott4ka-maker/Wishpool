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

struct WishItem: Codable { let img: String?; let sticker: String }
struct WishList: Codable { let n: Int; let items: [WishItem] }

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

struct Entry: TimelineEntry {
  let date: Date
  let p: Payload?
  /** wish photos, by their URL; only the wishes widget fills this */
  var imgs: [String: UIImage] = [:]
}

// MARK: - wish photos

/// A wish photo, shrunk and kept in the App Group folder, so the widget
/// downloads each one once. Only the four in the payload are kept: anything
/// else in the folder goes, or old photos would pile up for good.
func photo(_ urlString: String) async -> UIImage? {
  guard let url = URL(string: urlString), url.scheme == "https",
        let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup)?.appendingPathComponent("wimg", isDirectory: true)
  else { return nil }
  try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
  // the bucket key is unique enough to name the file by
  let file = dir.appendingPathComponent(url.path.replacingOccurrences(of: "/", with: "_") + ".jpg")
  if let d = try? Data(contentsOf: file), let img = UIImage(data: d) { return img }
  guard let (data, _) = try? await URLSession.shared.data(from: url), let img = UIImage(data: data) else { return nil }
  // a tile is about 56pt: a full photo would eat the widget's memory budget
  let side: CGFloat = 200
  let scale = max(side / max(img.size.width, 1), side / max(img.size.height, 1))
  let size = CGSize(width: img.size.width * scale, height: img.size.height * scale)
  let small = UIGraphicsImageRenderer(size: size).image { _ in img.draw(in: CGRect(origin: .zero, size: size)) }
  if let jpg = small.jpegData(compressionQuality: 0.8) { try? jpg.write(to: file) }
  return small
}

func keepOnly(_ names: Set<String>) {
  guard let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup)?.appendingPathComponent("wimg", isDirectory: true),
        let files = try? FileManager.default.contentsOfDirectory(atPath: dir.path) else { return }
  for f in files where !names.contains(f) { try? FileManager.default.removeItem(at: dir.appendingPathComponent(f)) }
}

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

/// The wishes widget: the same timeline, with the wish photos fetched first.
struct PhotoProvider: TimelineProvider {
  func placeholder(in context: Context) -> Entry { Entry(date: Date(), p: nil) }
  func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
    Task { completion(await entry()) }
  }
  func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
    Task {
      let e = await entry()
      let today = startOfToday()
      let days = (0..<7).compactMap { Calendar.current.date(byAdding: .day, value: $0, to: today) }
      let entries = [e] + days.dropFirst().map { Entry(date: $0, p: e.p, imgs: e.imgs) }
      completion(Timeline(entries: entries, policy: .atEnd))
    }
  }
  private func entry() async -> Entry {
    let p = load()
    var imgs: [String: UIImage] = [:]
    var keep = Set<String>()
    for it in p?.wishes.items ?? [] {
      guard let u = it.img, let url = URL(string: u) else { continue }
      keep.insert(url.path.replacingOccurrences(of: "/", with: "_") + ".jpg")
      if imgs[u] == nil, let img = await photo(u) { imgs[u] = img }
    }
    keepOnly(keep)
    return Entry(date: Date(), p: p, imgs: imgs)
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
            // further into the corner than before: it crowded the name (her call)
            Sticker(id: o.sticker, side: 76).offset(x: 30, y: -22)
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

// MARK: - your own wishes

/// One tile of the wish grid: the wish's own photo if it has one, else its
/// sticker, else a plus where there is room for one more. The tile does the
/// clipping, not the picture: a filled photo runs past its own frame, so its
/// corners came out square next to the empty ones.
struct WishTile: View {
  let item: WishItem?
  let img: UIImage?
  var radius: CGFloat = 12
  var side: CGFloat = 32
  var body: some View {
    RoundedRectangle(cornerRadius: radius, style: .continuous)
      .fill(Color.white.opacity(0.07))
      .overlay {
        if let item {
          if let img {
            Image(uiImage: img).resizable().scaledToFill()
          } else {
            Sticker(id: item.sticker, side: side)
          }
        } else {
          Image(systemName: "plus").font(.system(size: side * 0.55, weight: .semibold))
            .foregroundColor(.white.opacity(0.45))
        }
      }
      .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
  }
}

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
            let tiles = Array(p.wishes.items.prefix(4))
            VStack(spacing: 6) {
              ForEach(0..<2, id: \.self) { row in
                HStack(spacing: 6) {
                  ForEach(0..<2, id: \.self) { col in
                    let i = row * 2 + col
                    let it = i < tiles.count ? tiles[i] : nil
                    WishTile(item: it, img: it?.img.flatMap { entry.imgs[$0] })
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
    StaticConfiguration(kind: "wishes", provider: PhotoProvider()) { WishesView(entry: $0) }
      .configurationDisplayName(loc("Мои желания", "Мої бажання", "My wishes"))
      .description(loc("Сколько желаний в твоём списке.", "Скільки бажань у твоєму списку.", "How many wishes are on your list."))
      .supportedFamilies([.systemSmall])
  }
}

/// The same list, medium: the title on top and the wishes in one row across.
/// Four tiles always, a plus where a wish is missing, so a list with one thing
/// in it still reads as a widget rather than an empty plate (the medium list of
/// occasions failed exactly there).
struct WishesRowView: View {
  let entry: Entry
  var body: some View {
    let p = entry.p
    Group {
      if let p, p.premium == 1 {
        VStack(alignment: .leading, spacing: 10) {
          HStack {
            Text(p.s["wishesTitle"] ?? "My wishes").font(.system(size: 15, weight: .heavy)).foregroundColor(.white).lineLimit(1)
            Spacer(minLength: 8)
            if p.wishes.n > 0 {
              Text("\(p.wishes.n)").font(.system(size: 15, weight: .heavy)).foregroundColor(t2)
            }
          }
          if p.wishes.n == 0 {
            Text(p.s["wishesEmpty"] ?? "Add your first wish")
              .font(.system(size: 13, weight: .semibold)).foregroundColor(t2)
          }
          let tiles = Array(p.wishes.items.prefix(4))
          HStack(spacing: 8) {
            ForEach(0..<4, id: \.self) { i in
              let it = i < tiles.count ? tiles[i] : nil
              WishTile(item: it, img: it?.img.flatMap { entry.imgs[$0] }, radius: 14, side: 40)
            }
          }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      } else {
        Locked(text: p?.s["locked"] ?? "Premium")
      }
    }
    .widgetURL(URL(string: entry.p?.premium != 1 ? "wishpool://paywall?src=widget" : "wishpool://?src=widget"))
    .containerBackground(for: .widget) { TintGlow() }
  }
}

struct WishesRowWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "wishesRow", provider: PhotoProvider()) { WishesRowView(entry: $0) }
      .configurationDisplayName(loc("Список желаний", "Список бажань", "Wishlist"))
      .description(loc("Твои желания с фото в один ряд.", "Твої бажання з фото в один ряд.", "Your wishes with their photos, in a row."))
      .supportedFamilies([.systemMedium])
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
          HStack(spacing: 5) {
            Image(systemName: "plus").font(.system(size: 13, weight: .bold))
            Text(p.s["pasteBtn"] ?? "Add").font(.system(size: 13, weight: .bold)).lineLimit(1)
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

// MARK: - the lock screen

/// Her design (Figma 225:6772): the nearest occasion on the Lock Screen, as a
/// rectangle (icon, name, how long) and as a ring with the days in it. iOS
/// draws these in its own one-colour style, so there is no glow and no colour
/// here, only the shapes.
struct LockView: View {
  @Environment(\.widgetFamily) var family
  let entry: Entry
  /// the ring fills as the day comes closer, over the last month
  private func progress(_ n: Int) -> Double { max(0, min(1, 1 - Double(min(n, 30)) / 30)) }
  var body: some View {
    let p = entry.p
    let o = p?.next
    let n = o.flatMap { daysLeft($0, startOfToday()) }
    Group {
      if let p, p.premium == 1, let o, let n {
        if family == .accessoryCircular {
          Gauge(value: progress(n)) {
            Text("")
          } currentValueLabel: {
            VStack(spacing: -1) {
              Text("\(n)").font(.system(size: 20, weight: .bold))
              Text(dayWord(n, p.lang)).font(.system(size: 10, weight: .medium))
            }
          }
          .gaugeStyle(.accessoryCircularCapacity)
        } else {
          HStack(spacing: 8) {
            Image(systemName: o.md != nil ? "birthday.cake.fill" : "calendar")
              .font(.system(size: 18, weight: .medium))
            VStack(alignment: .leading, spacing: 1) {
              Text(o.name).font(.system(size: 15, weight: .semibold)).lineLimit(1)
              Text(n == 0 ? (p.s["today"] ?? "Today") : "\(p.s["inDays"] ?? "In") \(n) \(dayWord(n, p.lang))")
                .font(.system(size: 13, weight: .regular)).lineLimit(1).minimumScaleFactor(0.8)
            }
          }
          .frame(maxWidth: .infinity, alignment: .leading)
        }
      } else if family == .accessoryCircular {
        Image(systemName: "crown.fill").font(.system(size: 18, weight: .semibold))
      } else {
        HStack(spacing: 8) {
          Image(systemName: "crown.fill").font(.system(size: 17, weight: .medium))
          Text(p?.s["locked"] ?? "Premium").font(.system(size: 14, weight: .semibold)).lineLimit(2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      }
    }
    .widgetURL(URL(string: entry.p?.premium != 1
      ? "wishpool://paywall?src=widget"
      : entry.p?.next.map { "wishpool://room/\($0.roomId)?src=widget" } ?? "wishpool://?src=widget"))
    .containerBackground(.clear, for: .widget)
  }
}

struct LockWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "lock", provider: Provider()) { LockView(entry: $0) }
      .configurationDisplayName(loc("Ближайший праздник", "Найближче свято", "Next occasion"))
      .description(loc("Счётчик дней на экране блокировки.", "Лічильник днів на екрані блокування.", "A countdown on your Lock Screen."))
      .supportedFamilies([.accessoryRectangular, .accessoryCircular])
  }
}

@main
struct WishpoolWidgets: WidgetBundle {
  var body: some Widget {
    NextWidget()
    WishesWidget()
    WishesRowWidget()
    PasteWidget()
    LockWidget()
  }
}
