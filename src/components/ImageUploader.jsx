import { useState } from "react";
import {
  Box,
  Button,
  Grid,
  Card,
  CardMedia,
  Typography,
} from "@mui/material";
import AddPhotoAlternateIcon from "@mui/icons-material/AddPhotoAlternate";

export default function ImageUploader({
  images,
  setImages,
}) {
  const handleImages = (e) => {
    const files = Array.from(e.target.files);

    if (files.length === 0) return;

    setImages(files);
  };

  return (
    <Box mt={3}>
      <Typography
        variant="h6"
        sx={{ mb: 2 }}
      >
        Picha za Nyumba
      </Typography>

      <Button
        variant="contained"
        component="label"
        startIcon={<AddPhotoAlternateIcon />}
      >
        Chagua Picha

        <input
          hidden
          multiple
          accept="image/*"
          type="file"
          onChange={handleImages}
        />
      </Button>

      <Grid
        container
        spacing={2}
        mt={2}
      >
        {images.map((image, index) => (
          <Grid item xs={6} md={3} key={index}>
            <Card>
              <CardMedia
                component="img"
                height="160"
                image={URL.createObjectURL(image)}
                alt="House"
              />
            </Card>
          </Grid>
        ))}
      </Grid>
    </Box>
  );
}