import mongoose from "mongoose";
import bcrypt from "bcryptjs";

export interface IUser extends mongoose.Document {
  username: string;
  email: string;
  password?: string;
  googleId?: string;
  xp: number;
  level: number;
  streak: number;
  lastLogin?: Date;
  achievements: string[];
  isVerified: boolean;
  verificationToken?: string;
  verificationTokenExpires?: Date;
  resetPasswordToken?: string;
  resetPasswordExpires?: Date;
  matchPassword(enteredPassword: string): Promise<boolean>;
  /** Adds XP and returns how many levels were gained. */
  addXP(amount: number): number;
  updateStreak(): void;
}

export type UserDocument = mongoose.HydratedDocument<IUser>;

const userSchema = new mongoose.Schema<IUser>({
  username: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    minlength: 3,
    maxlength: 20,
    match: /^[a-z0-9_]+$/,
    trim: true,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  password: {
    type: String,
    required: false,
    select: false,
    minlength: 8,
    maxlength: 100,
  },
  googleId: {
    type: String,
    unique: true,
    sparse: true,
    trim: true,
  },
  xp: { type: Number, default: 0 },
  level: { type: Number, default: 1 },
  streak: { type: Number, default: 0 },
  lastLogin: Date,
  achievements: [String],
  isVerified: { type: Boolean, default: false },
  verificationToken: String,
  verificationTokenExpires: Date,
  resetPasswordToken: String,
  resetPasswordExpires: Date,
});


userSchema.pre("save", async function (next) {
  if (!this.isModified("password") || !this.password) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});


userSchema.methods.matchPassword = async function (enteredPassword: string) {
  if (!this.password) return false;
  return await bcrypt.compare(enteredPassword, this.password);
};

userSchema.methods.addXP = function (amount: number): number {
  let levelsGained = 0;
  this.xp += amount;

  while (this.xp >= this.level * 100) {
    this.xp -= this.level * 100;
    this.level++;
    levelsGained++;
  }

  return levelsGained;
};
userSchema.methods.updateStreak = function () {
  const nowUTC = new Date();
  const lastUTC = this.lastLogin ? new Date(this.lastLogin) : null;

  if (typeof this.streak !== "number") this.streak = 0;

  if (!lastUTC) {
    this.streak = 1;
    this.lastLogin = nowUTC;
    return;
  }

  const isSameDay =
    nowUTC.getUTCFullYear() === lastUTC.getUTCFullYear() &&
    nowUTC.getUTCMonth() === lastUTC.getUTCMonth() &&
    nowUTC.getUTCDate() === lastUTC.getUTCDate();

  if (isSameDay) {
    return;
  }

  const diffDays = Math.floor(
    (nowUTC.getTime() - lastUTC.getTime()) / (1000 * 60 * 60 * 24)
  );

  if (diffDays === 1) {
    this.streak++;
  } else {
    this.streak = 1;
  }

  this.lastLogin = nowUTC;
};






const User = mongoose.model<IUser>("User", userSchema);
export default User;