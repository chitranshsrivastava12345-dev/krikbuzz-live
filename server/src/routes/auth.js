import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '../db.js';
const router=Router();
const signup=z.object({email:z.string().email(),password:z.string().min(8),name:z.string().min(1).max(60)});
router.post('/signup',async(req,res)=>{const parsed=signup.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:'Invalid signup details'});const {email,password,name}=parsed.data;try{const passwordHash=await bcrypt.hash(password,12);const user=await prisma.user.create({data:{email:email.toLowerCase(),passwordHash,name}});return issue(user,res,201);}catch(e){if(e.code==='P2002')return res.status(409).json({error:'Email already registered'});throw e;}});
router.post('/login',async(req,res)=>{const {email,password}=req.body||{};if(typeof email!=='string'||typeof password!=='string')return res.status(400).json({error:'Email and password are required'});const user=await prisma.user.findUnique({where:{email:email.toLowerCase()}});if(!user||!(await bcrypt.compare(password,user.passwordHash)))return res.status(401).json({error:'Invalid email or password'});return issue(user,res);});
function issue(user,res,status=200){const safe={id:user.id,email:user.email,name:user.name,role:user.role};const token=jwt.sign(safe,process.env.JWT_SECRET,{expiresIn:'7d'});return res.status(status).json({token,user:safe});}
export default router;
