/**
 * Response translation for the supervisor chat. The supervisor generates
 * deterministic English answers over farm records; this module renders the
 * user-facing strings in their preferred language (en | zh | ms).
 *
 * Strategy: a curated phrase dictionary covering the supervisor's known
 * sentence patterns + goat-level fields (breeds, conditions, statuses), with
 * English passthrough for anything unmatched. Deterministic, no external
 * service, and screening vocabulary stays consistent.
 */

export type ChatLanguage = "en" | "zh" | "ms";

/** Longest-first phrase substitutions per language. */
const PHRASEBOOK: Record<Exclude<ChatLanguage, "en">, Array<[RegExp, string]>> = {
  zh: [
    [/As of ([^,]+), /g, "截至$1，"],
    [/start with the highest-risk goats\./g, "请优先检查风险最高的羊。"],
    [/No goats currently exceed normal thresholds\./g, "目前没有羊超出正常范围。"],
    [/There are (\d+) critical alerts open\./g, "当前有 $1 条严重警报。"],
    [/Veterinary review is recommended before any treatment decision\./g, "任何治疗决定前请先由兽医复核。"],
    [/Arrange urgent veterinary inspection for (G\d+)\./g, "请尽快为 $1 安排紧急兽医检查。"],
    [/Review the flagged goats at the next feeding round\./g, "下次喂食时复核被标记的羊。"],
    [/goat has not completed a scan for (\d+) hours?/g, "该羊已 $1 小时未完成扫描"],
    [/has not completed a scan for (\d+) hours?/g, "已 $1 小时未完成扫描"],
    [/Anemia screening confidence is (\d+)% with FAMACHA score (\d+) for (G\d+)\./g, "$3 的贫血筛查置信度为 $1%，FAMACHA 评分 $2。"],
    [/Orf screening confidence is (\d+)% for (G\d+)\./g, "$2 的羊口疮筛查置信度为 $1%。"],
    [/Pneumonia-risk confidence is (\d+)% with an elevated IR reading for (G\d+)\./g, "$2 的肺炎风险置信度为 $1%，红外读数偏高。"],
    [/Pneumonia-risk confidence is (\d+)% with a critical IR reading for (G\d+)\./g, "$2 的肺炎风险置信度为 $1%，红外读数严重偏高。"],
    [/Separate (G\d+) pending veterinary assessment\./g, "请将 $1 隔离，等待兽医评估。"],
    [/Inspect breathing and arrange veterinary review for (G\d+)\./g, "检查 $1 的呼吸并安排兽医复核。"],
    [/Arrange urgent veterinary inspection\./g, "请尽快安排紧急兽医检查。"],
    [/Inspect the enclosure and verify the scanning station\./g, "请检查围栏并核验扫描站。"],
    [/Encourage overdue goats to visit the station\./g, "引导逾期的羊前往扫描站。"],
    [/(\d+) of (\d+) active goats are present/g, "$2 只在册羊中有 $1 只在场"],
    [/(\d+) overdue for a scan\./g, "$1 只逾期未扫描。"],
    [/(\d+) missing \(no scan for 12\+ hours\)\./g, "$1 只失联（超过 12 小时无扫描）。"],
    [/(\d+) goat[s]? missing, (\d+) overdue\./g, "$1 只失联，$2 只逾期。"],
    [/MIA is not proof of theft; it means no scan occurred for at least 12 hours\./g, "失联并不等于被盗；仅表示至少 12 小时无扫描记录。"],
    [/Presence is based on the latest RFID-triggered Last Scan per goat\./g, "在场状态基于每只羊最近一次 RFID 扫描。"],
    [/there are (\d+) critical and (\d+) warning alerts open\./g, "当前有 $1 条严重警报和 $2 条警告警报。"],
    [/goats? currently need review, highest risk first\./g, "只羊需要复核，按风险从高到低排列。"],
    [/goat[s]? (?:has|have) critical screening results\./g, "只羊的筛查结果为危重。"],
    [/goat[s]? (?:is|are) classified as sick\./g, "只羊被判定为患病。"],
    [/overdue for a scan\./g, "只逾期未扫描。"],
    [/AI screening results are not diagnoses; veterinary review is recommended\./g, "AI 筛查结果不是诊断；建议由兽医复核。"],
    [/Screening result requires veterinary review\. AI confidence is not a diagnosis\./g, "筛查结果需兽医复核。AI 置信度不是诊断。"],
    [/Arrange veterinary inspection\./g, "请安排兽医检查。"],
    [/Inspect the missing goat's enclosure and the scanning station\./g, "请检查失联羊的围栏和扫描站。"],
    [/Pregnancy/g, "妊娠"],
    [/days pregnant/g, "妊娠天数"],
  ],
  ms: [
    [/As of ([^,]+), /g, "Setakat $1, "],
    [/start with the highest-risk goats\./g, "mulakan dengan kambing berisiko paling tinggi."],
    [/No goats currently exceed normal thresholds\./g, "Tiada kambing melebihi had biasa buat masa ini."],
    [/There are (\d+) critical alerts open\./g, "Terdapat $1 amaran kritikal terbuka."],
    [/Veterinary review is recommended before any treatment decision\./g, "Semakan veterinar disyorkan sebelum sebarang keputusan rawatan."],
    [/Arrange urgent veterinary inspection for (G\d+)\./g, "Atur pemeriksaan veterinar segera untuk $1."],
    [/Review the flagged goats at the next feeding round\./g, "Semak kambing bertanda pada pusingan makan seterusnya."],
    [/has not completed a scan for (\d+) hours?/g, "tidak membuat imbasan selama $1 jam"],
    [/Anemia screening confidence is (\d+)% with FAMACHA score (\d+) for (G\d+)\./g, "Keyakinan saringan anemia ialah $1% dengan skor FAMACHA $2 untuk $3."],
    [/Orf screening confidence is (\d+)% for (G\d+)\./g, "Keyakinan saringan orf ialah $1% untuk $2."],
    [/Pneumonia-risk confidence is (\d+)% with an elevated IR reading for (G\d+)\./g, "Keyakinan risiko pneumonia ialah $1% dengan bacaan IR tinggi untuk $2."],
    [/Pneumonia-risk confidence is (\d+)% with a critical IR reading for (G\d+)\./g, "Keyakinan risiko pneumonia ialah $1% dengan bacaan IR kritikal untuk $2."],
    [/Separate (G\d+) pending veterinary assessment\./g, "Asingkan $1 menunggu penilaian veterinar."],
    [/Inspect breathing and arrange veterinary review for (G\d+)\./g, "Periksa pernafasan $2 dan atur semakan veterinar."],
    [/Arrange urgent veterinary inspection\./g, "Atur pemeriksaan veterinar segera."],
    [/Inspect the enclosure and verify the scanning station\./g, "Periksa kandang dan sahkan stesen imbasan."],
    [/Encourage overdue goats to visit the station\./g, "Galakkan kambing tertunggak ke stesen imbasan."],
    [/(\d+) of (\d+) active goats are present/g, "$1 daripada $2 kambing aktif hadir"],
    [/(\d+) overdue for a scan\./g, "$1 tertunggak imbasan."],
    [/(\d+) missing \(no scan for 12\+ hours\)\./g, "$1 hilang (tiada imbasan lebih 12 jam)."],
    [/(\d+) goat[s]? missing, (\d+) overdue\./g, "$1 kambing hilang, $2 tertunggak."],
    [/MIA is not proof of theft; it means no scan occurred for at least 12 hours\./g, "MIA bukan bukti pencurian; ia bermaksud tiada imbasan sekurang-kurangnya 12 jam."],
    [/Presence is based on the latest RFID-triggered Last Scan per goat\./g, "Kehadiran berdasarkan Imbasan Terakhir RFID terkini setiap kambing."],
    [/there are (\d+) critical and (\d+) warning alerts open\./g, "terdapat $1 amaran kritikal dan $2 amaran amaran terbuka."],
    [/goats? currently need review, highest risk first\./g, "kambing perlu semakan, risiko tertinggi dahulu."],
    [/goat[s]? (?:has|have) critical screening results\./g, "kambing mempunyai hasil saringan kritikal."],
    [/goat[s]? (?:is|are) classified as sick\./g, "kambing dikelaskan sebagai sakit."],
    [/AI screening results are not diagnoses; veterinary review is recommended\./g, "Hasil saringan AI bukan diagnosis; semakan veterinar disyorkan."],
    [/Arrange veterinary inspection\./g, "Atur pemeriksaan veterinar."],
  ],
};

/** Goat-level vocabulary that appears inside sentences. */
const VOCAB: Record<Exclude<ChatLanguage, "en">, Array<[RegExp, string]>> = {
  zh: [
    [/health healthy/g, "健康"],
    [/health critical/g, "危重"],
    [/health sick/g, "患病"],
    [/suspected anemia/g, "疑似贫血"],
    [/suspected pneumonia risk/g, "疑似肺炎风险"],
    [/suspected orf/g, "疑似羊口疮"],
    [/last scan/g, "上次扫描"],
    [/missing/g, "失联"],
    [/present/g, "在场"],
    [/overdue/g, "逾期"],
    [/Jamnapari Mix/g, "Jamnapari 杂交"],
    [/Boer Mix/g, "波尔杂交"],
    [/Katjang/g, "Katjang 本地羊"],
  ],
  ms: [
    [/health healthy/g, "sihat"],
    [/health critical/g, "kritikal"],
    [/health sick/g, "sakit"],
    [/suspected anemia/g, "disyaki anemia"],
    [/suspected pneumonia risk/g, "disyaki risiko pneumonia"],
    [/suspected orf/g, "disyaki orf"],
    [/last scan/g, "imbasan terakhir"],
    [/missing/g, "hilang"],
    [/present/g, "hadir"],
    [/overdue/g, "tertunggak"],
  ],
};

/**
 * Translate supervisor English output into the target language. Goat IDs,
 * numbers and unknown phrases pass through untouched, so records stay
 * verifiable. English returns the input unchanged.
 */
export function translateAnswerText(text: string, lang: ChatLanguage): string {
  if (lang === "en" || !text) return text;
  let out = text;
  for (const [re, sub] of PHRASEBOOK[lang]) out = out.replace(re, sub);
  for (const [re, sub] of VOCAB[lang]) out = out.replace(re, sub);
  return out;
}
