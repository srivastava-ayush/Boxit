import express from "express";
import { protect } from "../middlewares/auth.middleware";
import { validateBody } from "../middlewares/validate.middleware";
import { workoutSchema } from "../validation/workout.schema";
import { asyncHandler } from "../utils/async-handler";
import { HttpError } from "../utils/http-error";
import User from "../models/user.model";

const workoutRouter = express.Router();

workoutRouter.post(
  "/",
  protect,
  validateBody(workoutSchema),
  asyncHandler(async (req, res) => {
    const { reps } = req.body;

    // protect() guarantees req.user is set.
    const user = await User.findById(req.user!._id);

    if (!user) {
      throw new HttpError(404, "User not found");
    }

    const levelBefore = user.level;
    const xpGained = reps * 2;

    user.addXP(xpGained);

    await user.save({ validateBeforeSave: false });

    const levelGained = user.level - levelBefore;
    const isNewLevel = levelGained > 0;

    res.json({
      success: true,
      message: isNewLevel ? "Workout complete! Level up!" : "Workout complete!",
      xpGained,
      xp: user.xp,
      level: user.level,
      levelGained,
      isNewLevel,
    });
  }),
);

export default workoutRouter;
