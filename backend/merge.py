import os
import shutil
import random
import glob
import xml.etree.ElementTree as ET
import re

print("Initiating Operation Vanguard: Advanced XML Parsing...")

zebra_dir = "datasets/zebra"
train_img = "datasets/road_hazards/dataset/dataset/train/images"
train_lbl = "datasets/road_hazards/dataset/dataset/train/labels"
valid_img = "datasets/road_hazards/dataset/dataset/valid/images"
valid_lbl = "datasets/road_hazards/dataset/dataset/valid/labels"

for p in [train_img, train_lbl, valid_img, valid_lbl]:
    os.makedirs(p, exist_ok=True)

def convert_bbox(size, box):
    dw = 1. / size[0]
    dh = 1. / size[1]
    x = (box[0] + box[1]) / 2.0
    y = (box[2] + box[3]) / 2.0
    w = box[1] - box[0]
    h = box[3] - box[2]
    return (x * dw, y * dh, w * dw, h * dh)

# 1. Bypass nested folders by searching recursively
xml_files = glob.glob(os.path.join(zebra_dir, "**", "*.xml"), recursive=True)
print(f"--> Found {len(xml_files)} XML files.")

# 2. Find all images
valid_exts = ('.jpg', '.jpeg', '.png', '.JPG', '.JPEG', '.PNG')
images = [f for f in os.listdir(zebra_dir) if f.endswith(valid_exts)]
print(f"--> Found {len(images)} images.")

img_dict = {os.path.splitext(img)[0]: img for img in images}
valid_pairs = []

# 3. Read inside the XML to find its true image match
for xml_path in xml_files:
    try:
        tree = ET.parse(xml_path)
        root = tree.getroot()
        filename_node = root.find('filename')
        
        if filename_node is not None:
            xml_img_basename = os.path.splitext(filename_node.text)[0]
            if xml_img_basename in img_dict:
                valid_pairs.append((img_dict[xml_img_basename], xml_path))
    except:
        continue

# Fallback: If the dataset author broke the <filename> tags, match sequentially
if len(valid_pairs) == 0 and len(xml_files) > 0 and len(images) > 0:
    print("--> XML internal names missing. Activating fallback sequential matching...")
    def natural_sort_key(s):
        return [int(text) if text.isdigit() else text.lower() for text in re.split('([0-9]+)', s)]
    
    xml_files_sorted = sorted(xml_files, key=natural_sort_key)
    images_sorted = sorted(images, key=natural_sort_key)
    
    pair_count = min(len(xml_files_sorted), len(images_sorted))
    for i in range(pair_count):
        valid_pairs.append((images_sorted[i], xml_files_sorted[i]))

print(f"--> Matched {len(valid_pairs)} image-annotation pairs.")

# 4. Split and extract
random.shuffle(valid_pairs)
split_idx = int(len(valid_pairs) * 0.8)
train_pairs = valid_pairs[:split_idx]
valid_pairs_split = valid_pairs[split_idx:]

def process_and_move(pairs, target_img_dir, target_lbl_dir):
    count = 0
    for img_name, xml_path in pairs:
        img_basename = os.path.splitext(img_name)[0]
        new_txt_path = os.path.join(target_lbl_dir, img_basename + ".txt")
        source_img_path = os.path.join(zebra_dir, img_name)
        
        try:
            tree = ET.parse(xml_path)
            root = tree.getroot()
            size = root.find('size')
            if size is not None:
                img_w = int(size.find('width').text)
                img_h = int(size.find('height').text)
                
                if img_w > 0 and img_h > 0:
                    with open(new_txt_path, 'w') as f_out:
                        for obj in root.iter('object'):
                            xmlbox = obj.find('bndbox')
                            b = (float(xmlbox.find('xmin').text), float(xmlbox.find('xmax').text), 
                                 float(xmlbox.find('ymin').text), float(xmlbox.find('ymax').text))
                            bb = convert_bbox((img_w, img_h), b)
                            f_out.write(f"3 {' '.join(map(str, bb))}\n")
                    
                    shutil.copy(source_img_path, os.path.join(target_img_dir, img_name))
                    count += 1
        except:
            pass
    return count

t_count = process_and_move(train_pairs, train_img, train_lbl)
v_count = process_and_move(valid_pairs_split, valid_img, valid_lbl)

print(f"Phase 2 Complete! Extracted and merged {t_count} train and {v_count} valid zebra crossings.")