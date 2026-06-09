import os
import re
import pandas as pd

# Define paths (Update these if paths are different)
csv_path = r"C:\Users\Admin\Downloads\Product-Master-Data.csv"
images_dir = r"C:\Users\Admin\Downloads\HDC images"
output_path = r"C:\Users\Admin\Downloads\Product-Master-Data-Updated.csv"

# Load the CSV
print(f"Loading {csv_path}...")
df = pd.read_csv(csv_path)

# Apply filters:
# type = finished_goods
# main_product_type in BARBIE, commercial, Disney, DIY, Ed-a-mamma, hamleys, (Blanks)
mpt_filters = ["BARBIE", "commercial", "Disney", "DIY", "Ed-a-mamma", "hamleys", ""]
df["main_product_type"] = df["main_product_type"].fillna("")

filtered_mask = (df["type"] == "finished_goods") & (df["main_product_type"].isin(mpt_filters))
filtered_indices = df[filtered_mask].index

print(f"Total rows in CSV: {len(df)}")
print(f"Filtered rows matching criteria: {len(filtered_indices)}")

# Get list of images
if os.path.exists(images_dir):
    images = [f for f in os.listdir(images_dir) if f.lower().endswith(('.png', '.jpg', '.jpeg', '.webp'))]
    print(f"Found {len(images)} images in {images_dir}")
else:
    images = []
    print(f"Warning: Image directory {images_dir} does not exist.")

# Map images to rows with empty image_url
empty_image_indices = df.loc[filtered_indices][df.loc[filtered_indices, "image_url"].isna()].index
print(f"Filtered rows with empty image_url: {len(empty_image_indices)}")

mapped_count = 0
image_idx = 0

for idx in empty_image_indices:
    if image_idx >= len(images):
        break
    
    sku = str(df.at[idx, "sku"])
    name = str(df.at[idx, "name"])
    matched_img = None
    
    # 1. Try to match by SKU inside filename
    for img in images:
        name_no_ext = os.path.splitext(img)[0]
        if sku.lower() in name_no_ext.lower():
            matched_img = img
            break
            
    # 2. Try to match by Product Name inside filename
    if not matched_img:
        for img in images:
            name_no_ext = os.path.splitext(img)[0]
            if name.lower() in name_no_ext.lower() or name_no_ext.lower() in name.lower():
                matched_img = img
                break
                
    # 3. If no match, assign sequentially
    if not matched_img:
        matched_img = images[image_idx]
        image_idx += 1
    else:
        # Remove matched image from pool so it's not reused if mapping sequentially
        if matched_img in images:
            images.remove(matched_img)
            
    # Fill the image_url column (here we use the filename, you can prepend a drive URL prefix if needed)
    df.at[idx, "image_url"] = matched_img
    mapped_count += 1

# Save updated CSV
df.to_csv(output_path, index=False)
print(f"Successfully updated CSV. Mapped {mapped_count} image URLs.")
print(f"Output saved to: {output_path}")
