import mongoose from 'mongoose';
const schema = new mongoose.Schema(
	{
		assessment: { type: mongoose.Schema.Types.ObjectId, ref: 'Assessment', required: true },
		student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
		batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true },
		marksObtained: { type: Number, min: 0 },
		maximumMarks: { type: Number, required: true },
		percentage: Number,
		status: { type: String, enum: ['Pass', 'Fail', 'Absent', 'Exempted'], required: true },
		remarks: String,
		evaluatedAt: { type: Date, default: Date.now },
		createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
		updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
		history: [
			{
				marksObtained: Number,
				status: String,
				remarks: String,
				modifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
				modifiedAt: { type: Date, default: Date.now },
			},
		],
	},
	{ timestamps: true }
);
schema.index({ assessment: 1, student: 1 }, { unique: true });
export default mongoose.model('AssessmentResult', schema);
