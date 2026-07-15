import { useState } from "react";

import {
  AppBar,
  Toolbar,
  Typography,
  Box,
  Drawer,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
} from "@mui/material";

import DashboardIcon from "@mui/icons-material/Dashboard";
import AddHomeIcon from "@mui/icons-material/AddHome";
import ApartmentIcon from "@mui/icons-material/Apartment";
import NotificationsIcon from "@mui/icons-material/Notifications";
import PersonIcon from "@mui/icons-material/Person";
import LogoutIcon from "@mui/icons-material/Logout";

import DashboardHome from "./owner/DashboardHome";
import AddHouse from "./owner/AddHouse";
import MyHouses from "./owner/MyHouses";
import Notifications from "./owner/Notifications";
import Profile from "./owner/Profile";

const drawerWidth = 240;

export default function OwnerDashboard() {
  const [page, setPage] = useState("dashboard");

  const renderPage = () => {
    switch (page) {
      case "dashboard":
        return <DashboardHome />;

      case "add":
        return <AddHouse />;

      case "houses":
        return <MyHouses />;

      case "notifications":
        return <Notifications />;

      case "profile":
        return <Profile />;

      default:
        return <DashboardHome />;
    }
  };

  return (
    <Box sx={{ display: "flex" }}>
      <AppBar
        position="fixed"
        sx={{
          ml: `${drawerWidth}px`,
          width: `calc(100% - ${drawerWidth}px)`,
        }}
      >
        <Toolbar>
          <Typography variant="h6">
            🏠 PUJU - Dashboard ya Mmiliki
          </Typography>
        </Toolbar>
      </AppBar>

      <Drawer
        variant="permanent"
        sx={{
          width: drawerWidth,
          "& .MuiDrawer-paper": {
            width: drawerWidth,
          },
        }}
      >
        <Toolbar />

        <List>
          <ListItem disablePadding>
            <ListItemButton onClick={() => setPage("dashboard")}>
              <ListItemIcon>
                <DashboardIcon />
              </ListItemIcon>

              <ListItemText primary="Dashboard" />
            </ListItemButton>
          </ListItem>

          <ListItem disablePadding>
            <ListItemButton onClick={() => setPage("add")}>
              <ListItemIcon>
                <AddHomeIcon />
              </ListItemIcon>

              <ListItemText primary="Chapisha Nyumba" />
            </ListItemButton>
          </ListItem>

          <ListItem disablePadding>
            <ListItemButton onClick={() => setPage("houses")}>
              <ListItemIcon>
                <ApartmentIcon />
              </ListItemIcon>

              <ListItemText primary="Nyumba Zangu" />
            </ListItemButton>
          </ListItem>

          <ListItem disablePadding>
            <ListItemButton onClick={() => setPage("notifications")}>
              <ListItemIcon>
                <NotificationsIcon />
              </ListItemIcon>

              <ListItemText primary="Notifications" />
            </ListItemButton>
          </ListItem>

          <ListItem disablePadding>
            <ListItemButton onClick={() => setPage("profile")}>
              <ListItemIcon>
                <PersonIcon />
              </ListItemIcon>

              <ListItemText primary="Profile" />
            </ListItemButton>
          </ListItem>

          <ListItem disablePadding>
            <ListItemButton>
              <ListItemIcon>
                <LogoutIcon />
              </ListItemIcon>

              <ListItemText primary="Logout" />
            </ListItemButton>
          </ListItem>
        </List>
      </Drawer>

      <Box
        component="main"
        sx={{
          flexGrow: 1,
          p: 4,
        }}
      >
        <Toolbar />

        {renderPage()}
      </Box>
    </Box>
  );
}