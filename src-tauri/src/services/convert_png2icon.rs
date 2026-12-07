use std::fs;
use std::fs::File;
use std::io::{BufWriter, Cursor};
use std::path::{Path, PathBuf};
use base64::{engine, Engine};
use icns::{IconFamily, IconType, Image};
use image::ImageFormat;
use serde::{Deserialize, Serialize};
use crate::{config, msg_echo, msg_unpack, utils};
use crate::utils::file_tools;
use image::io::Reader as ImageReader;


#[derive(Serialize, Deserialize, Debug)]
struct EasyUtilForIconsItem {
    label: String,
    filename: String,
    file_type: String,
    file_base64: String,
}

type EasyUtilForIconsReq = Vec<EasyUtilForIconsItem>;


#[derive(Serialize, Deserialize, Debug)]
struct EasyUtilForIconsRes {
    path: String,
}


pub fn get_icon_type_properties(icon_type: IconType) -> (usize, bool, bool) {
    match icon_type {
        // RGB
        IconType::RGB24_16x16 => (16, false, false),
        IconType::RGB24_32x32 => (32, false, false),
        IconType::RGB24_48x48 => (48, false, false),
        IconType::RGB24_128x128 => (128, false, false),

        // RGBA
        IconType::RGBA32_16x16 => (16, false, true),
        IconType::RGBA32_32x32 => (32, false, true),
        IconType::RGBA32_64x64 => (64, false, true),
        IconType::RGBA32_128x128 => (64, false, true),
        IconType::RGBA32_256x256 => (64, false, true),
        IconType::RGBA32_512x512 => (64, false, true),

        // RGBA X2
        IconType::RGBA32_16x16_2x => (16, true, true),
        IconType::RGBA32_32x32_2x => (32, true, true),
        IconType::RGBA32_128x128_2x => (128, true, true),
        IconType::RGBA32_256x256_2x => (256, true, true),
        IconType::RGBA32_512x512_2x => (512, true, true),
        _ => (0, false, false)
    }
}

pub fn run(msg: String) -> String {
    let payload = msg_unpack!(&msg, EasyUtilForIconsReq).expect("解析失败");

    let mut icon_family = IconFamily::new();

    for item in payload.iter() {
        let image_data = engine::general_purpose::STANDARD.decode(&item.file_base64);

        match image_data {
            Ok(data) => {
                let img_reader = ImageReader::new(Cursor::new(&data)).with_guessed_format().expect("esel....");
                let format = img_reader.format();

                if let Some(ImageFormat::Png) = format {
                    let img = img_reader.decode().expect("fail.1");
                    let mut png_data = Vec::new();
                    img.write_to(&mut Cursor::new(&mut png_data), ImageFormat::Png).expect("fail.2");
                    let icns_image = Image::read_png(Cursor::new(png_data)).expect("fail.3");
                    icon_family.add_icon(&icns_image).expect("fail.4");
                }
            }
            Err(e) => {
                println!("E: {}", e)
            }
        }
    }

    let path_easy_utils_icons_output = config::global_variable::get("PATH_EASY_UTILS_ICONS_OUTPUT").expect("文件导出路径不存在");
    let mut path = PathBuf::from(path_easy_utils_icons_output);

    let dir_path = Path::new(&path);
    if !dir_path.exists() {
        fs::create_dir_all(dir_path).expect("文件夹循环创建失败");
    }

    path.push(format!("{}.icns", utils::date::current_date_time_formatted()));

    let path_str = path.to_str().unwrap();
    let file = BufWriter::new(File::create(path_str).unwrap());
    icon_family.write(file).expect("写入失败");

    let _file_info = file_tools::get_file_info(&path);

    let res = EasyUtilForIconsRes {
        path: format!("{}", path_str)
    };

    msg_echo!(res, 1)
}