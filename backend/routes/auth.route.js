import express from "express"
import { login,logout,me } from "../controllers/auth.controller.js"
import protect from "../middleware/protect.js"

const authRouter = express.Router()

authRouter.post("/login", login)
authRouter.post("/logout", logout)
authRouter.get("/me",protect, me) //this route is protected and can only be accessed by logged in users. It will return the user data of the logged in user.

export default authRouter