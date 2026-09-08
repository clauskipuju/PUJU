import { useState, useEffect } from "react";

import { useNavigate } from "react-router-dom";
import Requests from "./owner/Requests";
import AssignmentTurnedInIcon from "@mui/icons-material/AssignmentTurnedIn";
import { logFirebaseError } from "../utils/firebaseError";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { usePageAppearance } from "../context/PageAppearanceContext";
import { appearanceBackgroundStyle } from "../utils/cms/pageAppearance";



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

  Divider,

  IconButton,

} from "@mui/material";



import MenuIcon from "@mui/icons-material/Menu";

import HomeIcon from "@mui/icons-material/Home";

import DashboardIcon from "@mui/icons-material/Dashboard";

import AddHomeIcon from "@mui/icons-material/AddHome";

import ApartmentIcon from "@mui/icons-material/Apartment";

import NotificationsIcon from "@mui/icons-material/Notifications";

import PersonIcon from "@mui/icons-material/Person";

import LogoutIcon from "@mui/icons-material/Logout";
import ChatIcon from "@mui/icons-material/Chat";
import SettingsIcon from "@mui/icons-material/Settings";



import DashboardHome from "./owner/DashboardHome";

import AddHouse from "./owner/AddHouse";

import MyHouses from "./owner/MyHouses";

import Notifications from "./owner/Notifications";

import Profile from "./owner/Profile";



const drawerWidth = 240;



export default function OwnerDashboard({

  variant = "owner",

}) {

  const { logout } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const isAgent = variant === "agent";
  const dashboardAppearance = usePageAppearance(isAgent ? "agent" : "owner");
  const dashboardBackground = appearanceBackgroundStyle(dashboardAppearance);



  const [page, setPage] = useState("dashboard");

  const [mobileOpen, setMobileOpen] = useState(false);

  const [isMobile, setIsMobile] = useState(

    typeof window !== "undefined" && window.innerWidth < 900

  );



  useEffect(() => {

    const onResize = () => {

      setIsMobile(window.innerWidth < 900);

    };



    window.addEventListener("resize", onResize);

    return () => window.removeEventListener("resize", onResize);

  }, []);



  const handleLogout = async () => {

    try {

      await logout();

      navigate("/");

    } catch (error) {

      logFirebaseError("OwnerDashboard.logout", error);

    }

  };



  const selectPage = (nextPage) => {

    setPage(nextPage);

    setMobileOpen(false);

  };



  const renderPage = () => {

    switch (page) {

      case "dashboard":

        return <DashboardHome variant={variant} />;



      case "requests":

        return <Requests />;



      case "add":

        return <AddHouse />;



      case "houses":

        return <MyHouses />;



      case "notifications":

        return <Notifications />;



      case "profile":

        return <Profile />;



      default:

        return <DashboardHome variant={variant} />;

    }

  };



  const drawerContent = (

    <>

      <Toolbar />



      <List>

        <ListItem disablePadding>

          <ListItemButton onClick={() => navigate("/")}>

            <ListItemIcon>

              <HomeIcon />

            </ListItemIcon>

            <ListItemText primary={t("dash.home")} />

          </ListItemButton>

        </ListItem>



        <Divider />



        <ListItem disablePadding>

          <ListItemButton onClick={() => selectPage("dashboard")}>

            <ListItemIcon>

              <DashboardIcon />

            </ListItemIcon>

            <ListItemText primary={t("nav.dashboard")} />

          </ListItemButton>

        </ListItem>



        <ListItem disablePadding>

          <ListItemButton onClick={() => selectPage("add")}>

            <ListItemIcon>

              <AddHomeIcon />

            </ListItemIcon>

            <ListItemText primary={t("dash.addHouse")} />

          </ListItemButton>

        </ListItem>



        <ListItem disablePadding>

          <ListItemButton onClick={() => selectPage("houses")}>

            <ListItemIcon>

              <ApartmentIcon />

            </ListItemIcon>

            <ListItemText primary={t("dash.myHousesNav")} />

          </ListItemButton>

        </ListItem>



        <ListItem disablePadding>

          <ListItemButton onClick={() => selectPage("requests")}>

            <ListItemIcon>

              <AssignmentTurnedInIcon />

            </ListItemIcon>

            <ListItemText primary={t("dash.requestsNav")} />

          </ListItemButton>

        </ListItem>



        <ListItem disablePadding>

          <ListItemButton onClick={() => selectPage("notifications")}>

            <ListItemIcon>

              <NotificationsIcon />

            </ListItemIcon>

            <ListItemText primary={t("dash.notificationsNav")} />

          </ListItemButton>

        </ListItem>



        <ListItem disablePadding>

          <ListItemButton onClick={() => selectPage("profile")}>

            <ListItemIcon>

              <PersonIcon />

            </ListItemIcon>

            <ListItemText primary={t("dash.profileNav")} />
          </ListItemButton>
        </ListItem>

        <ListItem disablePadding>
          <ListItemButton onClick={() => navigate("/messages")}>
            <ListItemIcon>
              <ChatIcon />
            </ListItemIcon>
            <ListItemText primary={t("dash.messagesNav")} />
          </ListItemButton>
        </ListItem>

        <ListItem disablePadding>
          <ListItemButton onClick={() => navigate("/settings")}>
            <ListItemIcon>
              <SettingsIcon />
            </ListItemIcon>
            <ListItemText primary={t("dash.settingsNav")} />
          </ListItemButton>
        </ListItem>

        <Divider sx={{ my: 1 }} />



        <ListItem disablePadding>

          <ListItemButton onClick={handleLogout}>

            <ListItemIcon>

              <LogoutIcon sx={{ color: "#f87171" }} />

            </ListItemIcon>

            <ListItemText primary={t("dash.logout")} />

          </ListItemButton>

        </ListItem>

      </List>

    </>

  );



  return (

    <Box sx={{ display: "flex" }}>

      <AppBar

        position="fixed"

        sx={{

          ml: { md: `${drawerWidth}px` },

          width: { xs: "100%", md: `calc(100% - ${drawerWidth}px)` },

          background:
            "linear-gradient(135deg, rgba(15,23,42,.96), rgba(30,64,175,.92))",

          boxShadow: "0 12px 30px rgba(0,0,0,.28)",

        }}

      >

        <Toolbar>

          {isMobile && (

            <IconButton

              color="inherit"

              edge="start"

              aria-label={t("dash.menu")}

              onClick={() => setMobileOpen(true)}

              sx={{ mr: 1 }}

            >

              <MenuIcon />

            </IconButton>

          )}



          <Typography variant="h6" sx={{ fontWeight: "bold", fontSize: { xs: "1rem", sm: "1.25rem" } }}>

            🏠 KIPUJU - {isAgent ? t("agent.dashboard") : t("owner.dashboard")}

          </Typography>

        </Toolbar>

      </AppBar>



      <Drawer

        variant={isMobile ? "temporary" : "permanent"}

        open={isMobile ? mobileOpen : true}

        onClose={() => setMobileOpen(false)}

        ModalProps={{ keepMounted: true }}

        sx={{

          width: drawerWidth,

          flexShrink: 0,

          "& .MuiDrawer-paper": {

            width: drawerWidth,

            boxSizing: "border-box",

            background:
              "linear-gradient(180deg, #0b1220 0%, #111827 100%)",

            color: "#e2e8f0",

            borderRight: "1px solid rgba(148,163,184,.12)",

          },

          "& .MuiListItemIcon-root": {
            color: "#93c5fd",
          },

          "& .MuiListItemText-primary": {
            fontWeight: 700,
          },

        }}

      >

        {drawerContent}

      </Drawer>



      <Box

        component="main"

        sx={{

          flexGrow: 1,

          p: { xs: 2, sm: 3, md: 4 },

          background:
            "radial-gradient(circle at 8% -8%, rgba(37,99,235,.16), transparent 32%), radial-gradient(circle at 92% 8%, rgba(255,152,0,.10), transparent 30%), linear-gradient(180deg, #e8eefc 0%, #f5f7fa 42%, #eef2ff 100%)",

          minHeight: "100vh",

          width: "100%",

          overflowX: "hidden",

          ...(dashboardBackground || {}),

        }}

      >

        <Toolbar />

        {renderPage()}

      </Box>

    </Box>

  );

}

