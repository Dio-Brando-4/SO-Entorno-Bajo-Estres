FROM quay.io/jupyter/scipy-notebook:2026-11-30

# psycopg2 para consultar PostgreSQL desde notebooks.
# PyTorch CPU para ejecutar el notebook de entrenamiento (Actividad 2) sin GPU.
USER root
RUN pip install --no-cache-dir psycopg2-binary \
    && pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch torchvision \
    && mkdir -p /home/jovyan/work \
    && chown -R jovyan:users /home/jovyan/work
USER jovyan

WORKDIR /home/jovyan/work
