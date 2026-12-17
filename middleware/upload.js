import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
export const uploadDir=path.resolve(process.env.UPLOAD_DIR||fileURLToPath(new URL('../uploads',import.meta.url)));
fs.mkdirSync(uploadDir,{recursive:true});
const allowed=new Set(['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/zip','application/x-zip-compressed','image/jpeg','image/png','image/webp']);
const storage=multer.diskStorage({destination:uploadDir,filename:(_req,file,cb)=>cb(null,`${Date.now()}-${Math.random().toString(36).slice(2)}${path.extname(file.originalname).toLowerCase()}`)});
export default multer({storage,limits:{fileSize:10*1024*1024},fileFilter:(_req,file,cb)=>cb(allowed.has(file.mimetype)?null:new Error('File type not supported.'),allowed.has(file.mimetype))});
