import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
    firebaseUid: {
        type: String,
        required: true,
        unique: true
    },
    name: {
        type: String,
        required: true,
        trim: true //trim whitespace from both ends of the string
    },
    email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true
    },
    profilePicture: {
        type: String,
        default: ""
    }
},{timestamps: true});

const User = mongoose.model("User", userSchema);

export default User;