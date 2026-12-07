import {invoke} from "@tauri-apps/api/tauri";

interface Response<T> {
    code: number,
    message: string,
    data: T
}

type Err = {
    code: number;
    message: string;
} | null;

class Invoke {
    static send<S, R>(ctrlName: string, data: S): Promise<[Err, R]> {
        return new Promise((resolve) => {
            invoke<string>(ctrlName, {msg: JSON.stringify(data)}).then((response) => {
                const result: Response<R> = JSON.parse(response);
                console.log('result:', result)
                if (result && result.code === 1) {
                    resolve([
                        null,
                        result.data
                    ]);
                } else {
                    resolve([
                        {
                            code: result?.code,
                            message: result?.message
                        },
                        result?.data
                    ]);
                }
            })
        })
    }
}

export {Invoke}