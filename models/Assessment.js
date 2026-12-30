import mongoose from 'mongoose';
const schema = new mongoose.Schema(
	{
		title: { type: String, required: true, trim: true },
		description: String,
		course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
		batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true },
		type: {
			type: String,
			enum: ['Practical', 'Written', 'Coding Test', 'Assignment', 'Project', 'MCQ Test', 'Weekly Assessment'],
			default: 'Practical',
		},
		date: { type: Date, required: true },
		maximumMarks: { type: Number, required: true, min: 1 },
		passingMarks: { type: Number, required: true, min: 0 },
		instructions: String,
		file: {
			filename: String,
			originalName: String,
			mimetype: String,
			size: Number,
			data: { type: Buffer, select: false },
		},
		createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
		archived: { type: Boolean, default: false },
	},
	{ timestamps: true }
);
export default mongoose.model('Assessment', schema);
