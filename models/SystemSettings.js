import mongoose from 'mongoose';

const schema = new mongoose.Schema(
	{
		key: { type: String, default: 'institute', unique: true },
		attendanceLockOnSubmit: { type: Boolean, default: true },
		trainerCorrectionRequestsEnabled: { type: Boolean, default: true },
		adminCorrectionApprovalEnabled: { type: Boolean, default: true },
		lastAttendanceReminderAt: Date,
		lastMonthlyReportPeriod: String,
	},
	{ timestamps: true }
);

export default mongoose.model('SystemSettings', schema);
