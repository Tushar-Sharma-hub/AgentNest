//Redus toolkit used for user authentication and state management.
import {  createSlice } from "@reduxjs/toolkit";


;

const authSlice = createSlice({
  name: "auth",

  initialState: {
    user: null,
    loading: true,
    error: null,
  },

  reducers: {
    setUser: (state, action) => { // Set the user data in the state when the user logs in or fetches their profile.
      state.user = action.payload; 
      state.loading = false;
      state.error = null;
    },

    clearUser: (state) => { // Clear the user data from the state when the user logs out.
      state.user = null;
      state.loading = false;
      state.error = null;
    },
  },
});

export const { setUser, clearUser } = authSlice.actions;
export default authSlice.reducer;