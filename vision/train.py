"""Train a tiny crop classifier on authorized, grouped train/val datasets.
This is a training pipeline, not a pretrained or validated recognition model.
Layout: dataset/{train,val}/{photo,screenshot}/{1m,...,9m,1p,...,9p,1s,...,9s,z,unknown}/*.jpg.
Split by original photo/physical set/game UI theme before cropping; never split adjacent video frames.
"""
import argparse, hashlib, json
from pathlib import Path
CLASSES=[f"{n}{s}" for s in "mps" for n in range(1,10)]+["z","unknown"]
def main():
    import numpy as np
    import tensorflow as tf
    p=argparse.ArgumentParser()
    p.add_argument("dataset",type=Path);p.add_argument("--out",type=Path,default=Path("build/vision"));p.add_argument("--epochs",type=int,default=15)
    args=p.parse_args();tf.keras.utils.set_random_seed(41)
    files={}
    hashes={}
    for split in ("train","val"):
        for domain in ("photo","screenshot"):
            rows=[]
            for label in CLASSES:
                paths=sorted(f for f in (args.dataset/split/domain/label).glob("*") if f.suffix.lower() in (".jpg",".jpeg",".png",".webp"))
                if not paths: raise SystemExit(f"Missing {split}/{domain}/{label}")
                for path in paths:
                    digest=hashlib.sha256(path.read_bytes()).hexdigest()
                    prior=hashes.setdefault(digest,split)
                    if prior!=split: raise SystemExit("Exact train/val leak")
                    rows.append((str(path),CLASSES.index(label)))
            files[split,domain]=rows
    def ds(rows,train=False):
        x,y=zip(*rows)
        def read(path,label):
            image=tf.io.decode_image(tf.io.read_file(path),channels=3,expand_animations=False);image.set_shape([None,None,3])
            return tf.image.resize_with_pad(image,96,96)/255.,label
        d=tf.data.Dataset.from_tensor_slices((list(x),list(y)))
        if train:d=d.shuffle(len(rows),seed=41)
        return d.map(read,num_parallel_calls=tf.data.AUTOTUNE).batch(32).prefetch(tf.data.AUTOTUNE)
    inp=tf.keras.Input((96,96,3))
    x=tf.keras.layers.RandomRotation(.06)(inp);x=tf.keras.layers.RandomContrast(.15)(x)
    x=tf.keras.layers.Conv2D(16,3,strides=2,padding="same",activation="relu")(x)
    for n in (24,32,48,64):
        x=tf.keras.layers.SeparableConv2D(n,3,strides=2,padding="same",activation="relu")(x)
        x=tf.keras.layers.BatchNormalization()(x)
    x=tf.keras.layers.GlobalAveragePooling2D()(x)
    out=tf.keras.layers.Dense(len(CLASSES),activation="softmax")(x)
    model=tf.keras.Model(inp,out)
    model.compile(optimizer="adam",loss="sparse_categorical_crossentropy",metrics=["accuracy"])
    model.fit(ds(files["train","photo"]+files["train","screenshot"],True),validation_data=ds(files["val","photo"]+files["val","screenshot"]),epochs=args.epochs)
    args.out.mkdir(parents=True,exist_ok=True)
    model.save(args.out/"crop-classifier.keras")
    converter=tf.lite.TFLiteConverter.from_keras_model(model)
    converter.optimizations=[tf.lite.Optimize.DEFAULT]
    def representative():
        for x,_ in ds(files["train","photo"][:150]+files["train","screenshot"][:150]).unbatch().take(300):
            yield [tf.expand_dims(x,0)]
    converter.representative_dataset=representative
    converter.target_spec.supported_ops=[tf.lite.OpsSet.TFLITE_BUILTINS_INT8]
    converter.inference_input_type=tf.int8;converter.inference_output_type=tf.int8
    binary=converter.convert();(args.out/"crop-classifier-int8.tflite").write_bytes(binary)
    runtime=tf.lite.Interpreter(model_content=binary);runtime.allocate_tensors()
    inp=runtime.get_input_details()[0];out=runtime.get_output_details()[0]
    metrics={}
    for domain in ("photo","screenshot"):
        total=correct=confident=confident_correct=0
        for x,y in ds(files["val",domain]).unbatch():
            scale,zero=inp["quantization"];q=np.clip(np.rint(x.numpy()/scale+zero),-128,127).astype(np.int8)[None,...]
            runtime.set_tensor(inp["index"],q);runtime.invoke();raw=runtime.get_tensor(out["index"])[0]
            scale,zero=out["quantization"];scores=(raw.astype(np.float32)-zero)*scale
            pred=int(scores.argmax());truth=int(y.numpy());total+=1;correct+=pred==truth
            if scores[pred]>=.8:confident+=1;confident_correct+=pred==truth
        metrics[domain]={"n":total,"int8_top1":correct/total,"coverage_at_0_8":confident/total,"accuracy_when_confident":confident_correct/confident if confident else None}
    (args.out/"metadata.json").write_text(json.dumps({"classes":CLASSES,"input":[96,96,3],"bytes":len(binary),"metrics":metrics},indent=2))
    print(metrics, "bytes",len(binary))
if __name__=="__main__":main()
