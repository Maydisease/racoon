class ImageUtil {
  static getBase64Size(base64: string): Promise<{ width: number, height: number } | null> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = function () {
        resolve({width: img.width, height: img.height});
      };
      img.onerror = function (error) {
        resolve(null)
      };
      img.src = base64;
    });
  }

  static fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (reader.result) {
          resolve(reader.result as string);
        } else {
          reject('File could not be read');
        }
      };

      reader.onerror = () => {
        reject('Error reading file');
      };
      reader.readAsDataURL(file);
    });
  }

  static getBase64ImageType(base64: string, disabledDefault = false) {
    const match = base64.match(/^data:image\/(\w+);base64,/);
    let imageType = disabledDefault ? null : "png";
    if (match) {
      imageType = match[1];
    }
    return imageType;
  }

  static checkBase64IsImage(base64: string) {
    const imageType = ImageUtil.getBase64ImageType(base64, true);
    if (imageType) {
      const imageTypes = ["png", "jpg", "jpeg", "gif", "webp"];
      return imageTypes.includes(imageType);
    } else {
      return false;
    }
  }

}

export {ImageUtil}
