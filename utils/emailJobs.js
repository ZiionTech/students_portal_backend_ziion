import Attendance from "../models/Attendance.js";
import AssessmentResult from "../models/AssessmentResult.js";
import NotificationLog from "../models/NotificationLog.js";
import Student from "../models/Student.js";
import SystemSettings from "../models/SystemSettings.js";
import { mailIsConfigured, sendEmail } from "./mailer.js";

const attendanceStatuses = ["Present", "Online", "Late"];
const escapeHtml = (value = "") =>
  String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ],
  );
const istParts = (value) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(value)
      .map(({ type, value: part }) => [type, part]),
  );
const dateKey = (value) => {
  const parts = istParts(value);
  return `${parts.year}-${parts.month}-${parts.day}`;
};
const monthKey = (value) => {
  const parts = istParts(value);
  return `${parts.year}-${parts.month}`;
};
const monthBounds = (key) => {
  const [year, month] = key.split("-").map(Number);
  return {
    from: new Date(Date.UTC(year, month - 1, 1) - 330 * 60000),
    to: new Date(Date.UTC(year, month, 1) - 330 * 60000),
  };
};
const dateLabel = (value) =>
  new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
  }).format(value);
const emailFrame = (title, content) => `<!doctype html><html><body style="margin:0;padding:24px 10px;background:#f5f5f3;font-family:Arial,sans-serif;color:#292929"><table role="presentation" align="center" width="680" cellpadding="0" cellspacing="0" style="width:100%;max-width:680px;background:#fff;border:1px solid #e8e5df;border-radius:10px;overflow:hidden"><tr><td style="padding:20px 26px;background:#171717;border-bottom:4px solid #f5a000"><div style="font-size:13px;font-weight:bold;letter-spacing:.1em;color:#f5a000">ZIION TECHNOLOGY</div><div style="margin-top:5px;font-size:10px;letter-spacing:.12em;color:#fff">STUDENTS RECORDS PORTAL</div></td></tr><tr><td style="padding:24px 26px 10px"><h1 style="margin:0;font-size:21px;color:#222">${title}</h1></td></tr><tr><td style="padding:8px 26px 26px;font-size:14px;line-height:1.6;color:#454545">${content}</td></tr><tr><td style="padding:14px 26px;border-top:1px solid #eee9e0;font-size:11px;line-height:1.5;color:#888">Automated student update from Ziion Technology. Please contact your company administrator if you have questions.</td></tr></table></body></html>`;

async function sendOnce(type, periodKey, student, message) {
  if (!student.email) return true;
  if (await NotificationLog.exists({ type, student: student._id, periodKey }))
    return true;
  try {
    await sendEmail({ to: student.email, ...message });
    await NotificationLog.create({
      type,
      student: student._id,
      periodKey,
      recipient: student.email,
    });
    return true;
  } catch (error) {
    console.error(
      `[email-jobs] ${type} failed for ${student.email}: ${error.message}`,
    );
    return false;
  }
}

async function attendanceReminders(now) {
  const settings = await SystemSettings.findOneAndUpdate(
    { key: "institute" },
    { $setOnInsert: { key: "institute", lastAttendanceReminderAt: now } },
    { upsert: true, new: true },
  );
  const intervalDays = Math.max(
    1,
    Number(process.env.ATTENDANCE_REMINDER_INTERVAL_DAYS || 15),
  );
  if (!settings.lastAttendanceReminderAt) {
    settings.lastAttendanceReminderAt = now;
    await settings.save();
    return;
  }
  const dueAt = new Date(
    settings.lastAttendanceReminderAt.getTime() + intervalDays * 86400000,
  );
  if (now < dueAt) return;
  const periodKey = dateKey(dueAt);
  const rows = await Attendance.aggregate([
    {
      $group: {
        _id: "$student",
        total: { $sum: 1 },
        attended: {
          $sum: { $cond: [{ $in: ["$status", attendanceStatuses] }, 1, 0] },
        },
      },
    },
    {
      $lookup: {
        from: "students",
        localField: "_id",
        foreignField: "_id",
        as: "student",
      },
    },
    { $unwind: "$student" },
    {
      $match: {
        "student.archived": false,
        "student.status": "Active",
        "student.email": { $type: "string", $ne: "" },
        total: { $gt: 0 },
      },
    },
    {
      $project: {
        student: 1,
        percentage: { $multiply: [{ $divide: ["$attended", "$total"] }, 100] },
      },
    },
    { $match: { percentage: { $lt: 75 } } },
  ]);
  let complete = true;
  for (const row of rows) {
    const percentage = Math.round(row.percentage);
    const name = escapeHtml(row.student.name);
    complete =
      (await sendOnce("attendance-reminder", periodKey, row.student, {
        subject: "Attendance reminder: your attendance is below 75%",
        text: `Hello ${row.student.name}, your overall attendance is ${percentage}%, which is below the required 75%. Please contact your trainer to discuss a plan to improve it.`,
        html: emailFrame("Attendance reminder", `<p style="margin:0 0 16px">Hello ${name},</p><p style="margin:0 0 16px">Your overall attendance is below the required 75%.</p><table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px;background:#fff7e8;border:1px solid #f2d69b;border-radius:8px"><tr><td style="padding:13px 17px;color:#6b4c13;font-size:13px">Your attendance</td><td style="padding:10px 17px;color:#d88700;font-weight:bold;font-size:24px">${percentage}%</td></tr></table><p style="margin:0">Please contact your trainer to discuss a plan to improve it.</p>`),
      })) && complete;
  }
  if (complete) {
    settings.lastAttendanceReminderAt = now;
    await settings.save();
  }
}

async function monthlyReports(now) {
  const currentMonth = monthKey(now);
  const settings = await SystemSettings.findOne({ key: "institute" });
  if (!settings || settings.lastMonthlyReportPeriod === currentMonth) return;
  const currentDate = istParts(now);
  let reportYear = Number(currentDate.year);
  let reportMonth = Number(currentDate.month) - 1;
  if (reportMonth === 0) {
    reportYear -= 1;
    reportMonth = 12;
  }
  const reportPeriod = `${reportYear}-${String(reportMonth).padStart(2, "0")}`;
  const { from, to } = monthBounds(reportPeriod);
  const [students, attendance, results] = await Promise.all([
    Student.find({
      archived: false,
      status: "Active",
      email: { $type: "string", $ne: "" },
    }).select("_id name email studentId"),
    Attendance.find({ date: { $gte: from, $lt: to } })
      .populate("batch", "name")
      .sort({ date: 1 }),
    AssessmentResult.find({ evaluatedAt: { $gte: from, $lt: to } })
      .populate("assessment batch", "title name")
      .sort({ evaluatedAt: 1 }),
  ]);
  const attendanceByStudent = new Map();
  const resultsByStudent = new Map();
  for (const item of attendance) {
    const key = String(item.student);
    if (!attendanceByStudent.has(key)) attendanceByStudent.set(key, []);
    attendanceByStudent.get(key).push(item);
  }
  for (const item of results) {
    const key = String(item.student);
    if (!resultsByStudent.has(key)) resultsByStudent.set(key, []);
    resultsByStudent.get(key).push(item);
  }
  let complete = true;
  for (const student of students) {
    const studentAttendance =
      attendanceByStudent.get(String(student._id)) || [];
    const studentResults = resultsByStudent.get(String(student._id)) || [];
    const attendanceRows = studentAttendance
      .map(
        (item) =>
          `<tr><td style="padding:9px;border-bottom:1px solid #eee9e0">${dateLabel(item.date)}</td><td style="padding:9px;border-bottom:1px solid #eee9e0">${escapeHtml(item.batch?.name || "—")}</td><td style="padding:9px;border-bottom:1px solid #eee9e0">${escapeHtml(item.status)}</td></tr>`,
      )
      .join("");
    const resultRows = studentResults
      .map(
        (item) =>
          `<tr><td style="padding:9px;border-bottom:1px solid #eee9e0">${dateLabel(item.evaluatedAt)}</td><td style="padding:9px;border-bottom:1px solid #eee9e0">${escapeHtml(item.assessment?.title || "Assessment")}</td><td style="padding:9px;border-bottom:1px solid #eee9e0">${escapeHtml(item.batch?.name || "—")}</td><td style="padding:9px;border-bottom:1px solid #eee9e0">${item.marksObtained ?? "—"} / ${item.maximumMarks}</td><td style="padding:9px;border-bottom:1px solid #eee9e0">${escapeHtml(item.status)}</td></tr>`,
      )
      .join("");
    const textAttendance =
      studentAttendance
        .map(
          (item) =>
            `${dateLabel(item.date)} — ${item.batch?.name || "Batch"} — ${item.status}`,
        )
        .join("\n") || "No attendance records this month.";
    const textResults =
      studentResults
        .map(
          (item) =>
            `${dateLabel(item.evaluatedAt)} — ${item.assessment?.title || "Assessment"} — ${item.marksObtained ?? "—"}/${item.maximumMarks} — ${item.status}`,
        )
        .join("\n") || "No assessment results this month.";
    complete =
      (await sendOnce("monthly-report", reportPeriod, student, {
        subject: `Your attendance and assessment report for ${reportPeriod}`,
        text: `Hello ${student.name},\n\nAttendance records:\n${textAttendance}\n\nAssessment records:\n${textResults}`,
        html: emailFrame(`Monthly student report · ${reportPeriod}`, `<p style="margin:0 0 16px">Hello ${escapeHtml(student.name)}, here are your records for <strong>${reportPeriod}</strong>.</p><h2 style="margin:22px 0 9px;font-size:16px;color:#292929">Attendance</h2><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:12px"><thead><tr><th align="left" style="padding:9px;background:#fff7e8;border-bottom:1px solid #efdfc2">Date</th><th align="left" style="padding:9px;background:#fff7e8;border-bottom:1px solid #efdfc2">Batch</th><th align="left" style="padding:9px;background:#fff7e8;border-bottom:1px solid #efdfc2">Status</th></tr></thead><tbody>${attendanceRows || '<tr><td colspan="3" style="padding:9px">No attendance records this month.</td></tr>'}</tbody></table><h2 style="margin:24px 0 9px;font-size:16px;color:#292929">Assessments</h2><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:12px"><thead><tr><th align="left" style="padding:9px;background:#fff7e8;border-bottom:1px solid #efdfc2">Date</th><th align="left" style="padding:9px;background:#fff7e8;border-bottom:1px solid #efdfc2">Assessment</th><th align="left" style="padding:9px;background:#fff7e8;border-bottom:1px solid #efdfc2">Batch</th><th align="left" style="padding:9px;background:#fff7e8;border-bottom:1px solid #efdfc2">Marks</th><th align="left" style="padding:9px;background:#fff7e8;border-bottom:1px solid #efdfc2">Status</th></tr></thead><tbody>${resultRows || '<tr><td colspan="5" style="padding:9px">No assessment results this month.</td></tr>'}</tbody></table>`),
      })) && complete;
  }
  if (complete) {
    await SystemSettings.updateOne(
      { key: "institute" },
      { $set: { lastMonthlyReportPeriod: currentMonth } },
      { upsert: true },
    );
  }
}

let running = false;
export async function runEmailJobs(now = new Date()) {
  if (running || !mailIsConfigured()) return;
  running = true;
  try {
    await attendanceReminders(now);
    await monthlyReports(now);
  } catch (error) {
    console.error(`[email-jobs] Scheduled email job failed: ${error.message}`);
  } finally {
    running = false;
  }
}

export function startEmailJobs() {
  if (!mailIsConfigured()) {
    console.info(
      "[email-jobs] SMTP is not configured; scheduled student emails are disabled.",
    );
    return;
  }
  void runEmailJobs();
  const timer = setInterval(() => void runEmailJobs(), 60 * 60 * 1000);
  timer.unref?.();
  console.info("[email-jobs] Scheduled student emails are enabled.");
}
